/** Super administrator portal. Every route requires the SUPER_ADMIN role (enforced server-side). */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, pool, query, tx } from '../db/pool.js';
import { requireRole } from '../middleware/auth.js';
import { idParam, validate } from '../middleware/common.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { applyChangeRequest, ENTITY_TABLES, logActivity, notify, recordVerificationEvent } from '../services/core.js';

export const superAdminRouter = Router();
superAdminRouter.use(requireRole('SUPER_ADMIN'));

const VSTATUS = z.enum(['VERIFIED_OFFICIAL', 'RECENTLY_UPDATED', 'PENDING_VERIFICATION', 'REPORTED_OUTDATED']);
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 80);

// ------------------------------------------------------------------ Analytics
superAdminRouter.get('/stats', async (_req, res) => {
  const [totals, byRole, daily, topTemples, topSearches, actions, lfByStatus] = await Promise.all([
    one(`SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM temples) AS temples, (SELECT count(*) FROM states) AS states,
                (SELECT count(*) FROM cities) AS cities, (SELECT count(*) FROM festivals) AS festivals, (SELECT count(*) FROM itineraries) AS itineraries,
                (SELECT count(*) FROM lost_found_cases WHERE status NOT IN ('RETURNED','CLOSED')) AS open_cases,
                (SELECT count(*) FROM change_requests WHERE status = 'PENDING') AS pending_changes,
                (SELECT count(*) FROM reports WHERE status IN ('OPEN','IN_REVIEW')) AS open_reports,
                (SELECT count(*) FROM temples WHERE verification_status = 'VERIFIED_OFFICIAL') AS verified_temples,
                (SELECT count(*) FROM reviews) AS reviews,
                (SELECT count(*) FROM activity_log WHERE action = 'AI_QUESTION' AND created_at > now() - interval '7 days') AS ai_questions_7d`),
    query(`SELECT r.name AS role, count(u.id) AS count FROM roles r LEFT JOIN users u ON u.role_id = r.id GROUP BY r.name ORDER BY r.name`),
    query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*) FROM activity_log a WHERE a.created_at::date = d::date) AS events,
                  (SELECT count(DISTINCT user_id) FROM activity_log a WHERE a.created_at::date = d::date) AS active_users
             FROM generate_series(CURRENT_DATE - 13, CURRENT_DATE, interval '1 day') d ORDER BY d`),
    query(`SELECT id, name, slug, view_count FROM temples ORDER BY view_count DESC LIMIT 8`),
    query(`SELECT lower(metadata->>'q') AS term, count(*) AS count FROM activity_log WHERE action = 'SEARCH' AND metadata ? 'q' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`),
    query(`SELECT action, count(*) AS count FROM activity_log WHERE created_at > now() - interval '30 days' GROUP BY action ORDER BY count DESC LIMIT 12`),
    query(`SELECT status, count(*) AS count FROM lost_found_cases GROUP BY status`),
  ]);
  res.json({ totals, byRole, daily, topTemples, topSearches, actions, lfByStatus });
});

superAdminRouter.get('/activity', validate({ query: z.object({ userId: z.string().uuid().optional(), action: z.string().max(40).optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at, u.full_name, u.email
       FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
      WHERE ($1::uuid IS NULL OR a.user_id = $1) AND ($2::text IS NULL OR a.action = $2) ORDER BY a.created_at DESC LIMIT 150`,
    [req.valid.query.userId ?? null, req.valid.query.action ?? null],
  );
  res.json({ activity: rows });
});

// ------------------------------------------------------------------ Users & temple admins
superAdminRouter.get('/users', validate({ query: z.object({ q: z.string().max(80).optional(), role: z.string().max(20).optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT u.id, u.email, u.full_name, r.name AS role, u.is_active, u.home_country, u.created_at, u.last_login_at,
            (SELECT coalesce(json_agg(json_build_object('id', t.id, 'name', t.name)), '[]') FROM admin_assignments a JOIN temples t ON t.id = a.temple_id WHERE a.user_id = u.id) AS assigned_temples
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE ($1::text IS NULL OR u.email ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%') AND ($2::text IS NULL OR r.name = $2)
      ORDER BY u.created_at DESC LIMIT 200`,
    [req.valid.query.q ?? null, req.valid.query.role ?? null],
  );
  res.json({ users: rows });
});

superAdminRouter.post(
  '/users',
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email(), fullName: z.string().trim().min(2).max(100), password: z.string().min(8).max(128), role: z.enum(['USER', 'TEMPLE_ADMIN', 'SUPER_ADMIN']), templeIds: z.array(z.number().int().positive()).max(50).optional() }) }),
  async (req, res) => {
    const b = req.valid.body;
    if (await one('SELECT 1 FROM users WHERE lower(email) = $1', [b.email])) throw conflict('Email already registered');
    const hash = await bcrypt.hash(b.password, 12);
    const user = await tx(async (c) => {
      const u = (await c.query(`INSERT INTO users (email, password_hash, full_name, role_id) VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name = $4)) RETURNING id`, [b.email, hash, b.fullName, b.role])).rows[0];
      await c.query('INSERT INTO user_preferences (user_id) VALUES ($1)', [u.id]);
      for (const t of b.templeIds ?? []) await c.query('INSERT INTO admin_assignments (user_id, temple_id, assigned_by) VALUES ($1,$2,$3)', [u.id, t, req.user!.id]);
      return u;
    });
    await logActivity(req.user!.id, 'USER_CREATED', 'user', user.id, { role: b.role });
    res.status(201).json({ id: user.id });
  },
);

superAdminRouter.patch(
  '/users/:id',
  validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ role: z.enum(['USER', 'TEMPLE_ADMIN', 'SUPER_ADMIN']).optional(), isActive: z.boolean().optional() }) }),
  async (req, res) => {
    if (req.valid.params.id === req.user!.id) throw badRequest('You cannot change your own role or status');
    const b = req.valid.body;
    const row = await one(
      `UPDATE users SET role_id = coalesce((SELECT id FROM roles WHERE name = $2), role_id), is_active = coalesce($3, is_active),
         token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING id`,
      [req.valid.params.id, b.role ?? null, b.isActive ?? null],
    );
    if (!row) throw notFound('User not found');
    if (b.role && b.role !== 'TEMPLE_ADMIN') await query('DELETE FROM admin_assignments WHERE user_id = $1', [row.id]);
    await logActivity(req.user!.id, 'USER_UPDATED', 'user', row.id, b);
    res.json({ ok: true });
  },
);

superAdminRouter.post('/assignments', validate({ body: z.object({ userId: z.string().uuid(), templeId: z.number().int().positive() }) }), async (req, res) => {
  const u = await one(`SELECT r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`, [req.valid.body.userId]);
  if (!u) throw notFound('User not found');
  if (u.role !== 'TEMPLE_ADMIN') throw badRequest('Only TEMPLE_ADMIN users can be assigned to temples');
  await query('INSERT INTO admin_assignments (user_id, temple_id, assigned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [req.valid.body.userId, req.valid.body.templeId, req.user!.id]);
  await notify(req.valid.body.userId, 'Temple assigned', 'A temple was assigned to your administrator account.', '/admin');
  res.status(201).json({ ok: true });
});

superAdminRouter.delete('/assignments', validate({ body: z.object({ userId: z.string().uuid(), templeId: z.number().int().positive() }) }), async (req, res) => {
  await query('DELETE FROM admin_assignments WHERE user_id = $1 AND temple_id = $2', [req.valid.body.userId, req.valid.body.templeId]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ States & cities
const stateBody = z.object({ name: z.string().trim().min(2).max(80), code: z.string().trim().min(2).max(4).toUpperCase(), kind: z.enum(['STATE', 'UT']), region: z.string().trim().min(2).max(40), description: z.string().max(1000).nullable().optional() });
superAdminRouter.post('/states', validate({ body: stateBody }), async (req, res) => {
  const b = req.valid.body;
  res.status(201).json({ state: await one(`INSERT INTO states (name, slug, code, kind, region, description) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [b.name, slugify(b.name), b.code, b.kind, b.region, b.description ?? null]) });
});
superAdminRouter.put('/states/:id', validate({ params: idParam, body: stateBody }), async (req, res) => {
  const b = req.valid.body;
  const row = await one(`UPDATE states SET name=$2, slug=$3, code=$4, kind=$5, region=$6, description=$7, updated_at=now() WHERE id=$1 RETURNING *`, [req.valid.params.id, b.name, slugify(b.name), b.code, b.kind, b.region, b.description ?? null]);
  if (!row) throw notFound('State not found');
  res.json({ state: row });
});
superAdminRouter.delete('/states/:id', validate({ params: idParam }), async (req, res) => {
  if (await one('SELECT 1 FROM cities WHERE state_id = $1', [req.valid.params.id])) throw badRequest('Remove or move the cities in this state first');
  await query('DELETE FROM states WHERE id = $1', [req.valid.params.id]);
  res.json({ ok: true });
});

const cityBody = z.object({ stateId: z.number().int().positive(), name: z.string().trim().min(2).max(80), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), description: z.string().max(1000).nullable().optional(), foodNotes: z.string().max(1000).nullable().optional(), transportNotes: z.string().max(1000).nullable().optional() });
superAdminRouter.post('/cities', validate({ body: cityBody }), async (req, res) => {
  const b = req.valid.body;
  res.status(201).json({ city: await one(`INSERT INTO cities (state_id, name, slug, latitude, longitude, description, food_notes, transport_notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, name, slug`, [b.stateId, b.name, slugify(b.name), b.latitude, b.longitude, b.description ?? null, b.foodNotes ?? null, b.transportNotes ?? null]) });
});
superAdminRouter.put('/cities/:id', validate({ params: idParam, body: cityBody }), async (req, res) => {
  const b = req.valid.body;
  const row = await one(`UPDATE cities SET state_id=$2, name=$3, slug=$4, latitude=$5, longitude=$6, description=$7, food_notes=$8, transport_notes=$9, updated_at=now() WHERE id=$1 RETURNING id, name, slug`, [req.valid.params.id, b.stateId, b.name, slugify(b.name), b.latitude, b.longitude, b.description ?? null, b.foodNotes ?? null, b.transportNotes ?? null]);
  if (!row) throw notFound('City not found');
  res.json({ city: row });
});
superAdminRouter.delete('/cities/:id', validate({ params: idParam }), async (req, res) => {
  if (await one('SELECT 1 FROM temples WHERE city_id = $1', [req.valid.params.id])) throw badRequest('Remove or move the temples in this city first');
  await query('DELETE FROM cities WHERE id = $1', [req.valid.params.id]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Temples (direct management)
superAdminRouter.get('/temples', validate({ query: z.object({ q: z.string().max(80).optional(), status: VSTATUS.optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT t.id, t.slug, t.name, t.main_deity, t.verification_status, t.is_published, t.is_demo, t.updated_at, t.verified_at, c.name AS city_name, s.name AS state_name,
            (SELECT count(*) FROM admin_assignments a WHERE a.temple_id = t.id) AS admin_count
       FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id
      WHERE ($1::text IS NULL OR t.name ILIKE '%' || $1 || '%') AND ($2::text IS NULL OR t.verification_status = $2) ORDER BY t.name`,
    [req.valid.query.q ?? null, req.valid.query.status ?? null],
  );
  res.json({ temples: rows });
});

const templeBody = z.object({
  name: z.string().trim().min(2).max(200),
  cityId: z.number().int().positive(),
  mainDeity: z.string().trim().min(2).max(200),
  deityTags: z.array(z.string().trim().toLowerCase().max(40)).max(10).default([]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  shortDescription: z.string().trim().min(10).max(400),
  description: z.string().max(5000).nullable().optional(),
  history: z.string().max(5000).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  officialWebsite: z.string().url().max(300).nullable().optional().or(z.literal('')),
  artStyle: z.enum(['north', 'south', 'east', 'hill', 'heritage', 'modern']).default('north'),
  isPublished: z.boolean().default(true),
  isDemo: z.boolean().default(false),
  infoSource: z.string().max(300).nullable().optional(),
});

superAdminRouter.post('/temples', validate({ body: templeBody }), async (req, res) => {
  const b = req.valid.body;
  const row = await one(
    `INSERT INTO temples (slug, name, city_id, main_deity, deity_tags, latitude, longitude, short_description, description, history, address, official_website, art_style, is_published, is_demo, info_source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id, slug`,
    [`${slugify(b.name)}-${Date.now().toString(36).slice(-4)}`, b.name, b.cityId, b.mainDeity, b.deityTags, b.latitude, b.longitude, b.shortDescription, b.description ?? null, b.history ?? null, b.address ?? null, b.officialWebsite || null, b.artStyle, b.isPublished, b.isDemo, b.infoSource ?? null],
  );
  await logActivity(req.user!.id, 'TEMPLE_CREATED', 'temple', row.id);
  res.status(201).json({ temple: row });
});

superAdminRouter.put('/temples/:id', validate({ params: idParam, body: templeBody }), async (req, res) => {
  const b = req.valid.body;
  const row = await one(
    `UPDATE temples SET name=$2, city_id=$3, main_deity=$4, deity_tags=$5, latitude=$6, longitude=$7, short_description=$8, description=$9, history=$10,
       address=$11, official_website=$12, art_style=$13, is_published=$14, is_demo=$15, info_source=coalesce($16, info_source), updated_at=now() WHERE id=$1 RETURNING id, slug`,
    [req.valid.params.id, b.name, b.cityId, b.mainDeity, b.deityTags, b.latitude, b.longitude, b.shortDescription, b.description ?? null, b.history ?? null, b.address ?? null, b.officialWebsite || null, b.artStyle, b.isPublished, b.isDemo, b.infoSource ?? null],
  );
  if (!row) throw notFound('Temple not found');
  await logActivity(req.user!.id, 'TEMPLE_UPDATED', 'temple', row.id);
  res.json({ temple: row });
});

superAdminRouter.delete('/temples/:id', validate({ params: idParam }), async (req, res) => {
  await query('DELETE FROM temples WHERE id = $1', [req.valid.params.id]);
  await logActivity(req.user!.id, 'TEMPLE_DELETED', 'temple', req.valid.params.id);
  res.json({ ok: true });
});

/** Set the verification status of a temple record or one of its sub-records. */
superAdminRouter.patch(
  '/verification/:entityType/:id',
  validate({
    params: z.object({ entityType: z.enum(['TEMPLE', 'TIMING', 'RULE', 'FACILITY', 'FESTIVAL']), id: z.coerce.number().int().positive() }),
    body: z.object({ status: VSTATUS, source: z.string().max(300).optional().nullable(), sourceUrl: z.string().url().max(500).optional().nullable().or(z.literal('')), note: z.string().max(500).optional(), cascade: z.boolean().optional() }),
  }),
  async (req, res) => {
    const { entityType, id } = req.valid.params;
    const b = req.valid.body;
    const table = ENTITY_TABLES[entityType];
    const cur = await one(`SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (!cur) throw notFound('Record not found');
    const srcCol = entityType === 'TEMPLE' ? 'info_source' : 'source';
    const verified = b.status === 'VERIFIED_OFFICIAL' || b.status === 'RECENTLY_UPDATED';
    await tx(async (c) => {
      await c.query(
        `UPDATE ${table} SET verification_status = $2, ${srcCol} = coalesce($3, ${srcCol}), source_url = coalesce($4, source_url),
           ${entityType === 'FESTIVAL' ? '' : `verified_by = CASE WHEN $5::boolean THEN $6::uuid ELSE NULL END, verified_at = CASE WHEN $5::boolean THEN now() ELSE NULL END,`} updated_at = now() WHERE id = $1`,
        entityType === 'FESTIVAL' ? [id, b.status, b.source ?? null, b.sourceUrl || null] : [id, b.status, b.source ?? null, b.sourceUrl || null, verified, req.user!.id],
      );
      if (entityType === 'TEMPLE' && b.cascade) {
        for (const sub of ['temple_timings', 'temple_rules', 'temple_facilities']) {
          await c.query(`UPDATE ${sub} SET verification_status = $2, source = coalesce($3, source), source_url = coalesce($4, source_url),
                           verified_by = CASE WHEN $5::boolean THEN $6::uuid ELSE NULL END, verified_at = CASE WHEN $5::boolean THEN now() ELSE NULL END, updated_at = now() WHERE temple_id = $1`,
            [id, b.status, b.source ?? null, b.sourceUrl || null, verified, req.user!.id]);
        }
      }
      await recordVerificationEvent(c, { templeId: entityType === 'TEMPLE' ? id : cur.temple_id ?? null, entityType, entityId: id, action: 'STATUS_SET', from: cur.verification_status, to: b.status, actorId: req.user!.id, note: b.note ?? null });
    });
    await logActivity(req.user!.id, 'VERIFICATION_SET', entityType.toLowerCase(), id, { status: b.status });
    res.json({ ok: true });
  },
);

superAdminRouter.get('/verification-events', async (_req, res) => {
  const rows = await query(
    `SELECT v.*, t.name AS temple_name, u.full_name AS actor_name FROM verification_events v LEFT JOIN temples t ON t.id = v.temple_id LEFT JOIN users u ON u.id = v.actor_id ORDER BY v.created_at DESC LIMIT 100`,
  );
  res.json({ events: rows });
});

// ------------------------------------------------------------------ Change requests
superAdminRouter.post(
  '/change-requests/:id/approve',
  validate({ params: idParam, body: z.object({ markAs: z.enum(['VERIFIED_OFFICIAL', 'RECENTLY_UPDATED']).default('VERIFIED_OFFICIAL'), note: z.string().max(500).optional() }) }),
  async (req, res) => {
    const cr = await one('SELECT * FROM change_requests WHERE id = $1', [req.valid.params.id]);
    if (!cr) throw notFound('Change request not found');
    if (cr.status !== 'PENDING') throw badRequest('This change request has already been reviewed');
    await tx(async (c) => {
      await applyChangeRequest(c, cr, req.user!.id, req.valid.body.markAs);
      await c.query(`UPDATE change_requests SET status = 'APPROVED', reviewed_by = $2, review_note = $3, reviewed_at = now() WHERE id = $1`, [cr.id, req.user!.id, req.valid.body.note ?? null]);
    });
    await notify(cr.submitted_by, 'Your update was approved', `${cr.summary} — now published as ${req.valid.body.markAs.replace('_', ' ').toLowerCase()}.`, '/admin');
    await logActivity(req.user!.id, 'CHANGE_APPROVED', 'temple', cr.temple_id);
    res.json({ ok: true });
  },
);

superAdminRouter.post('/change-requests/:id/reject', validate({ params: idParam, body: z.object({ note: z.string().trim().min(3).max(500) }) }), async (req, res) => {
  const cr = await one('SELECT * FROM change_requests WHERE id = $1', [req.valid.params.id]);
  if (!cr) throw notFound('Change request not found');
  if (cr.status !== 'PENDING') throw badRequest('This change request has already been reviewed');
  await query(`UPDATE change_requests SET status = 'REJECTED', reviewed_by = $2, review_note = $3, reviewed_at = now() WHERE id = $1`, [cr.id, req.user!.id, req.valid.body.note]);
  await recordVerificationEvent(pool, { templeId: cr.temple_id, entityType: cr.entity_type, entityId: cr.id, action: 'CHANGE_REJECTED', actorId: req.user!.id, note: req.valid.body.note });
  await notify(cr.submitted_by, 'Your update was not approved', `${cr.summary}: ${req.valid.body.note}`, '/admin');
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Reports
superAdminRouter.post(
  '/reports/:id/resolve',
  validate({ params: idParam, body: z.object({ action: z.enum(['RESOLVE', 'DISMISS']), response: z.string().trim().min(2).max(2000), restoreStatus: VSTATUS.optional() }) }),
  async (req, res) => {
    const r = await one('SELECT * FROM reports WHERE id = $1', [req.valid.params.id]);
    if (!r) throw notFound('Report not found');
    const b = req.valid.body;
    const table = ENTITY_TABLES[r.entity_type];
    await tx(async (c) => {
      await c.query(`UPDATE reports SET status = $2, response = $3, responded_by = $4, resolved_at = now() WHERE id = $1`, [r.id, b.action === 'RESOLVE' ? 'RESOLVED' : 'DISMISSED', b.response, req.user!.id]);
      if (table && r.entity_id) {
        // When dismissing, restore the status the record had before it was reported (unless told otherwise).
        let status = b.restoreStatus;
        if (!status && b.action === 'DISMISS') {
          const ev = (await c.query(`SELECT status_from FROM verification_events WHERE entity_type = $1 AND entity_id = $2 AND action = 'REPORTED' ORDER BY created_at DESC LIMIT 1`, [r.entity_type, r.entity_id])).rows[0];
          status = ev?.status_from ?? 'PENDING_VERIFICATION';
        }
        if (status) {
          const cur = (await c.query(`SELECT verification_status FROM ${table} WHERE id = $1`, [r.entity_id])).rows[0];
          if (cur) {
            await c.query(`UPDATE ${table} SET verification_status = $2 WHERE id = $1`, [r.entity_id, status]);
            await recordVerificationEvent(c, { templeId: r.temple_id, entityType: r.entity_type, entityId: r.entity_id, action: b.action === 'RESOLVE' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED', from: cur.verification_status, to: status, actorId: req.user!.id, note: b.response });
          }
        }
      }
    });
    if (r.user_id) await notify(r.user_id, 'Your report was reviewed', b.response.slice(0, 200));
    res.json({ ok: true });
  },
);

// ------------------------------------------------------------------ Reviews moderation
superAdminRouter.get('/reviews', validate({ query: z.object({ status: z.enum(['VISIBLE', 'HIDDEN', 'FLAGGED']).optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT r.*, t.name AS temple_name, u.full_name AS author, u.email FROM reviews r JOIN temples t ON t.id = r.temple_id JOIN users u ON u.id = r.user_id
      WHERE ($1::text IS NULL OR r.status = $1) ORDER BY r.created_at DESC LIMIT 200`,
    [req.valid.query.status ?? null],
  );
  res.json({ reviews: rows });
});

superAdminRouter.patch('/reviews/:id', validate({ params: idParam, body: z.object({ status: z.enum(['VISIBLE', 'HIDDEN', 'FLAGGED']) }) }), async (req, res) => {
  const row = await one('UPDATE reviews SET status = $2, updated_at = now() WHERE id = $1 RETURNING id', [req.valid.params.id, req.valid.body.status]);
  if (!row) throw notFound('Review not found');
  res.json({ ok: true });
});
