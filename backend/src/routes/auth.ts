import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, query, tx } from '../db/pool.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { badRequest, conflict, unauthorized } from '../utils/errors.js';
import { logActivity } from '../services/core.js';

export const authRouter = Router();
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-real-password', 10);

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

const TRAVEL_TYPES = ['SOLO', 'FRIENDS', 'FAMILY', 'CHILDREN', 'ELDERLY', 'WHEELCHAIR', 'INTERNATIONAL'] as const;

export async function loadProfile(userId: string) {
  return one(
    `SELECT u.id, u.email, u.full_name, r.name AS role, u.phone, u.home_country, u.preferred_language, u.created_at, u.last_login_at,
            coalesce(p.travel_types, '{}') AS travel_types, coalesce(p.accessibility_needs, '{}') AS accessibility_needs,
            p.dietary, coalesce(p.phrase_language, 'hi') AS phrase_language, coalesce(p.notify_email, false) AS notify_email,
            (SELECT coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'slug', t.slug)), '[]') FROM admin_assignments a JOIN temples t ON t.id = a.temple_id WHERE a.user_id = u.id) AS assigned_temples
       FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN user_preferences p ON p.user_id = u.id
      WHERE u.id = $1`,
    [userId],
  );
}

authRouter.post(
  '/register',
  validate({
    body: z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().toLowerCase().email().max(200),
      password,
      homeCountry: z.string().trim().max(80).optional(),
      travelTypes: z.array(z.enum(TRAVEL_TYPES)).max(7).optional(),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const exists = await one('SELECT 1 FROM users WHERE lower(email) = $1', [b.email]);
    if (exists) throw conflict('An account with this email already exists');
    const hash = await bcrypt.hash(b.password, 12);
    const user = await tx(async (c) => {
      const u = (await c.query(
        `INSERT INTO users (email, password_hash, full_name, role_id, home_country) VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name='USER'),$4)
         RETURNING id, token_version`,
        [b.email, hash, b.fullName, b.homeCountry ?? null],
      )).rows[0];
      await c.query('INSERT INTO user_preferences (user_id, travel_types) VALUES ($1,$2)', [u.id, b.travelTypes ?? []]);
      return u;
    });
    await logActivity(user.id, 'REGISTER');
    const token = signToken({ id: user.id, role: 'USER', token_version: user.token_version });
    res.status(201).json({ token, user: await loadProfile(user.id) });
  },
);

authRouter.post(
  '/login',
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) }) }),
  async (req, res) => {
    const { email, password: pw } = req.valid.body;
    const u = await one(
      `SELECT u.id, u.password_hash, u.is_active, u.token_version, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE lower(u.email) = $1`,
      [email],
    );
    // Same message for unknown email and wrong password (no account enumeration).
    const ok = u ? await bcrypt.compare(pw, u.password_hash) : await bcrypt.compare(pw, DUMMY_HASH);
    if (!u || !ok) throw unauthorized('Incorrect email or password');
    if (!u.is_active) throw unauthorized('This account has been deactivated');
    await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
    await logActivity(u.id, 'LOGIN');
    res.json({ token: signToken(u), user: await loadProfile(u.id) });
  },
);

/** Logout invalidates every token issued so far for this user. */
authRouter.post('/logout', requireAuth, async (req, res) => {
  await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [req.user!.id]);
  await logActivity(req.user!.id, 'LOGOUT');
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await loadProfile(req.user!.id) });
});

authRouter.patch(
  '/me',
  requireAuth,
  validate({
    body: z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      phone: z.string().trim().max(20).regex(/^[+0-9 -]*$/, 'Invalid phone').optional().nullable(),
      homeCountry: z.string().trim().max(80).optional().nullable(),
      preferredLanguage: z.string().max(5).optional(),
      travelTypes: z.array(z.enum(TRAVEL_TYPES)).max(7).optional(),
      accessibilityNeeds: z.array(z.string().max(40)).max(10).optional(),
      dietary: z.string().max(80).optional().nullable(),
      phraseLanguage: z.string().max(5).optional(),
      notifyEmail: z.boolean().optional(),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const id = req.user!.id;
    await tx(async (c) => {
      await c.query(
        `UPDATE users SET full_name = coalesce($2, full_name), phone = CASE WHEN $3::boolean THEN $4 ELSE phone END,
           home_country = CASE WHEN $5::boolean THEN $6 ELSE home_country END, preferred_language = coalesce($7, preferred_language), updated_at = now()
         WHERE id = $1`,
        [id, b.fullName ?? null, b.phone !== undefined, b.phone ?? null, b.homeCountry !== undefined, b.homeCountry ?? null, b.preferredLanguage ?? null],
      );
      await c.query(
        `INSERT INTO user_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [id],
      );
      await c.query(
        `UPDATE user_preferences SET travel_types = coalesce($2, travel_types), accessibility_needs = coalesce($3, accessibility_needs),
           dietary = CASE WHEN $4::boolean THEN $5 ELSE dietary END, phrase_language = coalesce($6, phrase_language),
           notify_email = coalesce($7, notify_email), updated_at = now() WHERE user_id = $1`,
        [id, b.travelTypes ?? null, b.accessibilityNeeds ?? null, b.dietary !== undefined, b.dietary ?? null, b.phraseLanguage ?? null, b.notifyEmail ?? null],
      );
    });
    await logActivity(id, 'PROFILE_UPDATED');
    res.json({ user: await loadProfile(id) });
  },
);

authRouter.post(
  '/change-password',
  requireAuth,
  validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: password }) }),
  async (req, res) => {
    const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
    if (!(await bcrypt.compare(req.valid.body.currentPassword, u.password_hash))) throw badRequest('Current password is incorrect');
    const hash = await bcrypt.hash(req.valid.body.newPassword, 12);
    const row = await one('UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING id, token_version', [req.user!.id, hash]);
    res.json({ ok: true, token: signToken({ id: row.id, role: req.user!.role, token_version: row.token_version }) });
  },
);
