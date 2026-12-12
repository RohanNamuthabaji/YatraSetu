import { Router, type Request } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db/pool.js';
import { requireAuth, requireRole, type AuthUser } from '../middleware/auth.js';
import { assertImageBuffer, idParam, imageUpload, validate } from '../middleware/common.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { findMatches, generateCaseCode, maskContact } from '../services/lostFound.js';
import { logActivity, notify, notifyRole } from '../services/core.js';
import { storeImage } from '../providers/integrations.js';

export const lostFoundRouter = Router();

const CATEGORIES = ['BAG', 'WALLET', 'PHONE', 'DOCUMENTS', 'JEWELLERY', 'FOOTWEAR', 'CLOTHING', 'ELECTRONICS', 'KEYS', 'CHILD_ITEM', 'OTHER'] as const;
const STATUSES = ['OPEN', 'UNDER_INVESTIGATION', 'POSSIBLE_MATCH', 'RETURNED', 'CLOSED'] as const;

const createSchema = z
  .object({
    caseType: z.enum(['LOST', 'FOUND']),
    itemName: z.string().trim().min(2).max(120),
    category: z.enum(CATEGORIES),
    description: z.string().trim().min(5).max(2000),
    templeId: z.coerce.number().int().positive().optional().nullable(),
    locationText: z.string().trim().max(300).optional().nullable(),
    occurredOn: z.string().date(),
    approxTime: z.string().trim().max(40).optional().nullable(),
    contactName: z.string().trim().min(2).max(100),
    contactPhone: z.string().trim().max(20).regex(/^[+0-9 -]*$/, 'Invalid phone number').optional().nullable(),
    contactEmail: z.string().trim().email().max(200).optional().nullable().or(z.literal('')),
  })
  .refine((v) => v.contactPhone || v.contactEmail, { message: 'Provide a phone number or an email', path: ['contactPhone'] })
  .refine((v) => new Date(v.occurredOn) <= new Date(Date.now() + 86400000), { message: 'Date cannot be in the future', path: ['occurredOn'] });

async function canAdminCase(user: AuthUser, c: { temple_id: number | null }) {
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role !== 'TEMPLE_ADMIN' || !c.temple_id) return false;
  return !!(await one('SELECT 1 FROM admin_assignments WHERE user_id = $1 AND temple_id = $2', [user.id, c.temple_id]));
}

async function loadCase(id: number) {
  return one(
    `SELECT lf.*, t.name AS temple_name, t.slug AS temple_slug, m.case_code AS matched_case_code
       FROM lost_found_cases lf LEFT JOIN temples t ON t.id = lf.temple_id LEFT JOIN lost_found_cases m ON m.id = lf.matched_case_id
      WHERE lf.id = $1`,
    [id],
  );
}

async function caseAccess(req: Request, id: number) {
  const c = await loadCase(id);
  if (!c) throw notFound('Case not found');
  const isOwner = c.user_id === req.user!.id;
  const isAdmin = await canAdminCase(req.user!, c);
  if (!isOwner && !isAdmin) throw forbidden();
  return { c, isOwner, isAdmin };
}

lostFoundRouter.post('/', requireAuth, imageUpload.single('photo'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body ?? {});
  if (!parsed.success) throw badRequest('Validation failed', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  const b = parsed.data;
  if (b.templeId && !(await one('SELECT 1 FROM temples WHERE id = $1', [b.templeId]))) throw badRequest('Unknown temple');
  let photoUrl: string | null = null;
  if (req.file) photoUrl = await storeImage(req.file.buffer, assertImageBuffer(req.file.buffer), 'lost-found');

  const created = await tx(async (c) => {
    const row = (await c.query(
      `INSERT INTO lost_found_cases (case_code, case_type, user_id, item_name, category, description, temple_id, location_text, occurred_on, approx_time, photo_url, contact_name, contact_phone, contact_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id, case_code, case_type, temple_id`,
      [generateCaseCode(b.caseType), b.caseType, req.user!.id, b.itemName, b.category, b.description, b.templeId ?? null, b.locationText ?? null, b.occurredOn, b.approxTime ?? null, photoUrl, b.contactName, b.contactPhone || null, b.contactEmail || null],
    )).rows[0];
    await c.query(`INSERT INTO lost_found_updates (case_id, kind, message) VALUES ($1,'SYSTEM',$2)`, [row.id, `Case ${row.case_code} registered. Keep this case ID for tracking.`]);
    return row;
  });

  // Automatic matching
  const matches = await findMatches(created.id);
  const strong = matches.filter((m) => m.score >= 60);
  if (strong.length) {
    await query(`UPDATE lost_found_cases SET status = 'POSSIBLE_MATCH', updated_at = now() WHERE id = $1`, [created.id]);
    await query(`INSERT INTO lost_found_updates (case_id, kind, message) VALUES ($1,'MATCH',$2)`, [created.id, `Possible match: ${strong.map((m) => m.case_code).join(', ')}. An administrator will verify before contact details are shared.`]);
    for (const m of strong) {
      const other = await one('SELECT user_id, status FROM lost_found_cases WHERE id = $1', [m.id]);
      if (other?.status === 'OPEN') await query(`UPDATE lost_found_cases SET status = 'POSSIBLE_MATCH', updated_at = now() WHERE id = $1`, [m.id]);
      await query(`INSERT INTO lost_found_updates (case_id, kind, message) VALUES ($1,'MATCH',$2)`, [m.id, `A new ${created.case_type.toLowerCase()} report (${created.case_code}) may match this case.`]);
      if (other?.user_id) await notify(other.user_id, 'Possible lost & found match', `A new report may match your case ${m.case_code}.`, `/lost-found/${m.id}`);
    }
  }
  await notifyRole('SUPER_ADMIN', `New ${created.case_type.toLowerCase()} item report`, `${created.case_code}: ${b.itemName}`, '/super-admin?tab=lostfound');
  if (created.temple_id) await notifyRole('TEMPLE_ADMIN', `New ${created.case_type.toLowerCase()} item report`, `${created.case_code}: ${b.itemName}`, '/admin?tab=lostfound', created.temple_id);
  await logActivity(req.user!.id, 'LF_CASE_CREATED', 'lost_found', created.id, { type: created.case_type });
  res.status(201).json({ case: await loadCase(created.id), matches: matches.map((m) => ({ ...m })) });
});

lostFoundRouter.get('/mine', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT lf.id, lf.case_code, lf.case_type, lf.item_name, lf.category, lf.status, lf.occurred_on, lf.created_at, lf.updated_at, t.name AS temple_name, lf.photo_url
       FROM lost_found_cases lf LEFT JOIN temples t ON t.id = lf.temple_id WHERE lf.user_id = $1 ORDER BY lf.created_at DESC`,
    [req.user!.id],
  );
  res.json({ cases: rows });
});

lostFoundRouter.get('/code/:code', requireAuth, async (req, res) => {
  const row = await one('SELECT id FROM lost_found_cases WHERE case_code = $1', [String(req.params.code).toUpperCase()]);
  if (!row) throw notFound('No case with this ID');
  await caseAccess(req, row.id);
  res.json({ id: row.id });
});

// ------------------------------------------------------------------ Admin queue (temple admin: assigned temples only)
lostFoundRouter.get(
  '/admin/cases',
  requireRole('TEMPLE_ADMIN', 'SUPER_ADMIN'),
  validate({ query: z.object({ status: z.enum(STATUSES).optional(), type: z.enum(['LOST', 'FOUND']).optional(), q: z.string().max(80).optional() }) }),
  async (req, res) => {
    const f = req.valid.query;
    const isSuper = req.user!.role === 'SUPER_ADMIN';
    const rows = await query(
      `SELECT lf.id, lf.case_code, lf.case_type, lf.item_name, lf.category, lf.status, lf.occurred_on, lf.created_at, lf.updated_at,
              lf.location_text, lf.is_demo, t.name AS temple_name, m.case_code AS matched_case_code
         FROM lost_found_cases lf LEFT JOIN temples t ON t.id = lf.temple_id LEFT JOIN lost_found_cases m ON m.id = lf.matched_case_id
        WHERE ($1::boolean OR lf.temple_id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2))
          AND ($3::text IS NULL OR lf.status = $3) AND ($4::text IS NULL OR lf.case_type = $4)
          AND ($5::text IS NULL OR lf.case_code ILIKE '%' || $5 || '%' OR lf.item_name ILIKE '%' || $5 || '%')
        ORDER BY (lf.status IN ('RETURNED','CLOSED')), lf.created_at DESC`,
      [isSuper, req.user!.id, f.status ?? null, f.type ?? null, f.q ?? null],
    );
    res.json({ cases: rows });
  },
);

lostFoundRouter.get('/:id', requireAuth, validate({ params: idParam }), async (req, res) => {
  const { c, isOwner, isAdmin } = await caseAccess(req, req.valid.params.id);
  const updates = await query(
    `SELECT u.id, u.kind, u.message, u.status_to, u.is_internal, u.created_at,
            CASE WHEN a.id IS NULL THEN 'YatraSetu' WHEN a.id = $2 THEN 'You' ELSE split_part(a.full_name, ' ', 1) || CASE WHEN r.name <> 'USER' THEN ' (Admin)' ELSE '' END END AS author
       FROM lost_found_updates u LEFT JOIN users a ON a.id = u.author_id LEFT JOIN roles r ON r.id = a.role_id
      WHERE u.case_id = $1 AND ($3::boolean OR NOT u.is_internal) ORDER BY u.created_at`,
    [c.id, req.user!.id, isAdmin],
  );
  const matches = await findMatches(c.id);
  let matchDetails: any[] = matches;
  if (isAdmin) {
    // Admins may see the matched cases' contact information to mediate the return.
    matchDetails = await Promise.all(matches.map(async (m) => ({ ...m, contact: await one('SELECT contact_name, contact_phone, contact_email FROM lost_found_cases WHERE id = $1', [m.id]) })));
  }
  res.json({ case: isOwner || isAdmin ? c : maskContact(c), updates, matches: matchDetails, permissions: { isOwner, isAdmin } });
});

lostFoundRouter.post(
  '/:id/messages',
  requireAuth,
  validate({ params: idParam, body: z.object({ message: z.string().trim().min(1).max(2000), internal: z.boolean().optional() }) }),
  async (req, res) => {
    const { c, isAdmin } = await caseAccess(req, req.valid.params.id);
    const internal = isAdmin && !!req.valid.body.internal;
    await query(`INSERT INTO lost_found_updates (case_id, author_id, kind, message, is_internal) VALUES ($1,$2,'MESSAGE',$3,$4)`, [c.id, req.user!.id, req.valid.body.message, internal]);
    await query('UPDATE lost_found_cases SET updated_at = now() WHERE id = $1', [c.id]);
    if (isAdmin && !internal && c.user_id && c.user_id !== req.user!.id) await notify(c.user_id, `Update on case ${c.case_code}`, req.valid.body.message.slice(0, 160), `/lost-found/${c.id}`);
    if (!isAdmin) await notifyRole('SUPER_ADMIN', `Message on case ${c.case_code}`, req.valid.body.message.slice(0, 160), '/super-admin?tab=lostfound');
    res.status(201).json({ ok: true });
  },
);

/** Owner confirms the item has been returned to them (LOST) or handed over (FOUND). */
lostFoundRouter.post('/:id/confirm-return', requireAuth, validate({ params: idParam }), async (req, res) => {
  const { c, isOwner } = await caseAccess(req, req.valid.params.id);
  if (!isOwner) throw forbidden('Only the person who reported the case can confirm the return');
  if (['RETURNED', 'CLOSED'].includes(c.status)) throw badRequest('This case is already resolved');
  await tx(async (cl) => {
    await cl.query(`UPDATE lost_found_cases SET status = 'RETURNED', return_confirmed_at = now(), updated_at = now() WHERE id = $1`, [c.id]);
    await cl.query(`INSERT INTO lost_found_updates (case_id, author_id, kind, message, status_to) VALUES ($1,$2,'STATUS','Return confirmed by the reporter.','RETURNED')`, [c.id, req.user!.id]);
    if (c.matched_case_id) {
      await cl.query(`UPDATE lost_found_cases SET status = 'RETURNED', updated_at = now() WHERE id = $1 AND status NOT IN ('RETURNED','CLOSED')`, [c.matched_case_id]);
      await cl.query(`INSERT INTO lost_found_updates (case_id, kind, message, status_to) VALUES ($1,'STATUS','The linked case was confirmed as returned.','RETURNED')`, [c.matched_case_id]);
    }
  });
  await logActivity(req.user!.id, 'LF_RETURN_CONFIRMED', 'lost_found', c.id);
  res.json({ case: await loadCase(c.id) });
});

lostFoundRouter.post('/:id/close', requireAuth, validate({ params: idParam, body: z.object({ reason: z.string().trim().max(500).optional() }) }), async (req, res) => {
  const { c } = await caseAccess(req, req.valid.params.id);
  await query(`UPDATE lost_found_cases SET status = 'CLOSED', closed_at = now(), updated_at = now() WHERE id = $1`, [c.id]);
  await query(`INSERT INTO lost_found_updates (case_id, author_id, kind, message, status_to) VALUES ($1,$2,'STATUS',$3,'CLOSED')`, [c.id, req.user!.id, `Case closed.${req.valid.body.reason ? ` Reason: ${req.valid.body.reason}` : ''}`]);
  if (c.user_id && c.user_id !== req.user!.id) await notify(c.user_id, `Case ${c.case_code} closed`, req.valid.body.reason ?? 'Your case was closed by an administrator.', `/lost-found/${c.id}`);
  res.json({ case: await loadCase(c.id) });
});

lostFoundRouter.patch(
  '/:id/status',
  requireRole('TEMPLE_ADMIN', 'SUPER_ADMIN'),
  validate({ params: idParam, body: z.object({ status: z.enum(STATUSES), message: z.string().trim().max(1000).optional(), matchedCaseId: z.number().int().positive().nullable().optional() }) }),
  async (req, res) => {
    const { c, isAdmin } = await caseAccess(req, req.valid.params.id);
    if (!isAdmin) throw forbidden();
    const b = req.valid.body;
    await tx(async (cl) => {
      await cl.query(
        `UPDATE lost_found_cases SET status = $2, matched_case_id = CASE WHEN $3::boolean THEN $4 ELSE matched_case_id END,
           closed_at = CASE WHEN $2 = 'CLOSED' THEN now() ELSE closed_at END, updated_at = now() WHERE id = $1`,
        [c.id, b.status, b.matchedCaseId !== undefined, b.matchedCaseId ?? null],
      );
      if (b.matchedCaseId) await cl.query(`UPDATE lost_found_cases SET matched_case_id = $1, status = CASE WHEN status = 'OPEN' THEN 'POSSIBLE_MATCH' ELSE status END, updated_at = now() WHERE id = $2`, [c.id, b.matchedCaseId]);
      await cl.query(`INSERT INTO lost_found_updates (case_id, author_id, kind, message, status_to) VALUES ($1,$2,'STATUS',$3,$4)`, [c.id, req.user!.id, b.message || `Status changed to ${b.status.replace(/_/g, ' ').toLowerCase()}.`, b.status]);
    });
    if (c.user_id) await notify(c.user_id, `Case ${c.case_code}: ${b.status.replace(/_/g, ' ').toLowerCase()}`, b.message ?? 'The status of your case was updated.', `/lost-found/${c.id}`);
    await logActivity(req.user!.id, 'LF_STATUS', 'lost_found', c.id, { status: b.status });
    res.json({ case: await loadCase(c.id) });
  },
);

