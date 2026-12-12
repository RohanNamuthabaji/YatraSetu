/**
 * Temple administrator portal (also usable by super admins).
 * Every handler checks that the temple is assigned to the caller (assertTempleAccess) — the frontend is never trusted.
 */
import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../db/pool.js';
import { assertTempleAccess, requireRole } from '../middleware/auth.js';
import { assertImageBuffer, idParam, imageUpload, validate } from '../middleware/common.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { getTempleFull } from '../services/temples.js';
import { logActivity, notify, notifyRole } from '../services/core.js';
import { storeImage } from '../providers/integrations.js';

export const adminRouter = Router();
adminRouter.use(requireRole('TEMPLE_ADMIN', 'SUPER_ADMIN'));

const isSuper = (req: any) => req.user.role === 'SUPER_ADMIN';
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)').nullable().optional();

adminRouter.get('/temples', async (req, res) => {
  const rows = await query(
    `SELECT t.id, t.slug, t.name, t.verification_status, t.updated_at, c.name AS city_name, s.name AS state_name,
            (SELECT count(*) FROM change_requests cr WHERE cr.temple_id = t.id AND cr.status = 'PENDING') AS pending_changes,
            (SELECT count(*) FROM reports r WHERE r.temple_id = t.id AND r.status IN ('OPEN','IN_REVIEW')) AS open_reports,
            (SELECT count(*) FROM lost_found_cases lf WHERE lf.temple_id = t.id AND lf.status NOT IN ('RETURNED','CLOSED')) AS open_cases
       FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id
      WHERE $1::boolean OR t.id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2)
      ORDER BY t.name`,
    [isSuper(req), req.user!.id],
  );
  res.json({ temples: rows });
});

adminRouter.get('/temples/:id', validate({ params: idParam }), async (req, res) => {
  await assertTempleAccess(req.user!, req.valid.params.id);
  const temple = await getTempleFull(req.valid.params.id);
  if (!temple) throw notFound('Temple not found');
  const [changeRequests, reports, announcements, festivals, images] = await Promise.all([
    query(`SELECT cr.*, u.full_name AS submitted_by_name, rv.full_name AS reviewed_by_name FROM change_requests cr JOIN users u ON u.id = cr.submitted_by LEFT JOIN users rv ON rv.id = cr.reviewed_by WHERE cr.temple_id = $1 ORDER BY cr.created_at DESC`, [temple.id]),
    query(`SELECT r.*, split_part(u.full_name,' ',1) AS reporter FROM reports r LEFT JOIN users u ON u.id = r.user_id WHERE r.temple_id = $1 ORDER BY r.created_at DESC`, [temple.id]),
    query(`SELECT * FROM announcements WHERE temple_id = $1 ORDER BY created_at DESC`, [temple.id]),
    query(`SELECT * FROM festivals WHERE temple_id = $1 ORDER BY start_date DESC`, [temple.id]),
    query(`SELECT * FROM temple_images WHERE temple_id = $1 ORDER BY created_at DESC`, [temple.id]),
  ]);
  res.json({ temple, changeRequests, reports, announcements, festivals, images });
});

// ------------------------------------------------------------------ Corrections / updates for verification
const changeBody = z.discriminatedUnion('entityType', [
  z.object({
    entityType: z.literal('TEMPLE_INFO'),
    payload: z.object({
      name: z.string().trim().min(2).max(200).optional(),
      alt_names: z.string().max(300).nullable().optional(),
      main_deity: z.string().max(200).optional(),
      address: z.string().max(500).nullable().optional(),
      short_description: z.string().max(400).optional(),
      description: z.string().max(5000).nullable().optional(),
      history: z.string().max(5000).nullable().optional(),
      significance: z.string().max(3000).nullable().optional(),
      architecture: z.string().max(3000).nullable().optional(),
      traditions: z.string().max(3000).nullable().optional(),
      transport_info: z.string().max(2000).nullable().optional(),
      best_time_to_visit: z.string().max(500).nullable().optional(),
      typical_visit_minutes: z.number().int().min(10).max(1440).optional(),
      elderly_friendly: z.boolean().optional(),
      family_friendly: z.boolean().optional(),
      wheelchair_access: z.enum(['YES', 'PARTIAL', 'NO', 'UNKNOWN']).optional(),
      official_website: z.string().url().max(300).nullable().optional(),
      official_phone: z.string().max(40).nullable().optional(),
      official_email: z.string().email().max(200).nullable().optional(),
    }).refine((p) => Object.keys(p).length > 0, 'No changes supplied'),
  }),
  z.object({
    entityType: z.literal('TIMINGS'),
    payload: z.object({ items: z.array(z.object({ kind: z.enum(['GENERAL', 'DARSHAN', 'POOJA', 'SEVA', 'FESTIVAL']), label: z.string().trim().min(1).max(120), days: z.string().max(60).optional(), start_time: time, end_time: time, notes: z.string().max(300).nullable().optional() })).min(1).max(30) }),
  }),
  z.object({
    entityType: z.literal('RULES'),
    payload: z.object({ items: z.array(z.object({ category: z.enum(['DRESS_CODE', 'PHOTOGRAPHY', 'MOBILE', 'FOOTWEAR', 'ENTRY', 'OTHER']), title: z.string().trim().min(1).max(120), description: z.string().trim().min(1).max(1000) })).min(1).max(30) }),
  }),
  z.object({
    entityType: z.literal('FACILITIES'),
    payload: z.object({ items: z.array(z.object({ facility: z.enum(['PARKING', 'RESTROOM', 'DRINKING_WATER', 'WHEELCHAIR', 'CLOAKROOM', 'PRASADAM', 'MEDICAL', 'WAITING_AREA', 'ELDER_ASSIST', 'LOCKER']), availability: z.enum(['AVAILABLE', 'NOT_AVAILABLE', 'UNKNOWN']), details: z.string().max(300).nullable().optional() })).min(1).max(10) }),
  }),
]);

adminRouter.post('/temples/:id/change-requests', validate({ params: idParam }), async (req, res) => {
  const templeId = req.valid.params.id;
  await assertTempleAccess(req.user!, templeId);
  const parsed = changeBody.safeParse(req.body);
  if (!parsed.success) throw badRequest('Validation failed', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  const meta = z.object({ summary: z.string().trim().min(3).max(300), source: z.string().trim().max(300).optional().nullable(), sourceUrl: z.string().url().max(500).optional().nullable().or(z.literal('')) }).parse(req.body);
  const row = await one(
    `INSERT INTO change_requests (temple_id, submitted_by, entity_type, payload, summary, source, source_url) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [templeId, req.user!.id, parsed.data.entityType, JSON.stringify(parsed.data.payload), meta.summary, meta.source ?? null, meta.sourceUrl || null],
  );
  await logActivity(req.user!.id, 'CHANGE_SUBMITTED', 'temple', templeId, { entityType: parsed.data.entityType });
  await notifyRole('SUPER_ADMIN', 'Correction awaiting verification', meta.summary, '/super-admin?tab=verification');
  res.status(201).json({ changeRequest: row });
});

adminRouter.get('/change-requests', async (req, res) => {
  const rows = await query(
    `SELECT cr.*, t.name AS temple_name, t.slug AS temple_slug, u.full_name AS submitted_by_name, rv.full_name AS reviewed_by_name
       FROM change_requests cr JOIN temples t ON t.id = cr.temple_id JOIN users u ON u.id = cr.submitted_by LEFT JOIN users rv ON rv.id = cr.reviewed_by
      WHERE $1::boolean OR cr.temple_id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2)
      ORDER BY cr.created_at DESC LIMIT 200`,
    [isSuper(req), req.user!.id],
  );
  res.json({ changeRequests: rows });
});

// ------------------------------------------------------------------ Photos
adminRouter.post('/temples/:id/images', validate({ params: idParam }), imageUpload.single('image'), async (req, res) => {
  const templeId = req.valid.params.id;
  await assertTempleAccess(req.user!, templeId);
  if (!req.file) throw badRequest('Attach an image file');
  const url = await storeImage(req.file.buffer, assertImageBuffer(req.file.buffer), `temples-${templeId}`);
  const caption = typeof req.body.caption === 'string' ? req.body.caption.slice(0, 200) : null;
  const credit = typeof req.body.credit === 'string' ? req.body.credit.slice(0, 200) : null;
  const makePrimary = req.body.isPrimary === 'true';
  if (makePrimary) await query('UPDATE temple_images SET is_primary = false WHERE temple_id = $1', [templeId]);
  const img = await one(
    `INSERT INTO temple_images (temple_id, url, caption, credit, license, is_primary, status, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,'APPROVED',$7) RETURNING *`,
    [templeId, url, caption, credit, typeof req.body.license === 'string' ? req.body.license.slice(0, 100) : 'Provided by temple administration', makePrimary, req.user!.id],
  );
  await logActivity(req.user!.id, 'IMAGE_UPLOADED', 'temple', templeId);
  res.status(201).json({ image: img });
});

adminRouter.delete('/temples/:id/images/:imageId', validate({ params: idParam.extend({ imageId: z.coerce.number().int().positive() }) }), async (req, res) => {
  await assertTempleAccess(req.user!, req.valid.params.id);
  await query('DELETE FROM temple_images WHERE id = $1 AND temple_id = $2', [req.valid.params.imageId, req.valid.params.id]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Announcements (temple-specific; global ones for super admin)
const annBody = z.object({
  templeId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(3).max(3000),
  priority: z.enum(['INFO', 'IMPORTANT', 'URGENT']).default('INFO'),
  startsAt: z.string().datetime({ offset: true }).optional().nullable(),
  endsAt: z.string().datetime({ offset: true }).optional().nullable(),
});

adminRouter.get('/announcements', async (req, res) => {
  const rows = await query(
    `SELECT a.*, t.name AS temple_name, u.full_name AS created_by_name FROM announcements a LEFT JOIN temples t ON t.id = a.temple_id LEFT JOIN users u ON u.id = a.created_by
      WHERE $1::boolean OR a.temple_id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2) ORDER BY a.created_at DESC LIMIT 200`,
    [isSuper(req), req.user!.id],
  );
  res.json({ announcements: rows });
});

adminRouter.post('/announcements', validate({ body: annBody }), async (req, res) => {
  const b = req.valid.body;
  if (b.templeId) await assertTempleAccess(req.user!, b.templeId);
  else if (!isSuper(req)) throw forbidden('Only super administrators can publish platform-wide announcements');
  const row = await one(
    `INSERT INTO announcements (temple_id, title, body, priority, starts_at, ends_at, created_by) VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()),$6,$7) RETURNING *`,
    [b.templeId ?? null, b.title, b.body, b.priority, b.startsAt ?? null, b.endsAt ?? null, req.user!.id],
  );
  await logActivity(req.user!.id, 'ANNOUNCEMENT', 'announcement', row.id);
  res.status(201).json({ announcement: row });
});

adminRouter.delete('/announcements/:id', validate({ params: idParam }), async (req, res) => {
  const a = await one('SELECT * FROM announcements WHERE id = $1', [req.valid.params.id]);
  if (!a) throw notFound('Announcement not found');
  if (a.temple_id) await assertTempleAccess(req.user!, a.temple_id);
  else if (!isSuper(req)) throw forbidden();
  await query('DELETE FROM announcements WHERE id = $1', [a.id]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Festivals
const festBody = z.object({
  templeId: z.number().int().positive().nullable().optional(),
  name: z.string().trim().min(2).max(150),
  startDate: z.string().date(),
  endDate: z.string().date().nullable().optional(),
  dateStatus: z.enum(['CONFIRMED', 'APPROXIMATE', 'AWAITING_OFFICIAL']),
  description: z.string().trim().min(5).max(3000),
  specialTimings: z.string().max(1000).nullable().optional(),
  source: z.string().max(300).nullable().optional(),
  sourceUrl: z.string().url().max(500).nullable().optional().or(z.literal('')),
}).refine((f) => !f.endDate || f.endDate >= f.startDate, { message: 'End date must be on or after start date', path: ['endDate'] });

const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 80);

adminRouter.get('/festivals', async (req, res) => {
  const rows = await query(
    `SELECT f.*, t.name AS temple_name FROM festivals f LEFT JOIN temples t ON t.id = f.temple_id
      WHERE $1::boolean OR f.temple_id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2) ORDER BY f.start_date DESC`,
    [isSuper(req), req.user!.id],
  );
  res.json({ festivals: rows });
});

adminRouter.post('/festivals', validate({ body: festBody }), async (req, res) => {
  const b = req.valid.body;
  if (b.templeId) await assertTempleAccess(req.user!, b.templeId);
  else if (!isSuper(req)) throw forbidden('Temple administrators must attach festivals to an assigned temple');
  const t = b.templeId ? await one('SELECT t.city_id, c.state_id FROM temples t JOIN cities c ON c.id = t.city_id WHERE t.id = $1', [b.templeId]) : null;
  const status = b.dateStatus === 'CONFIRMED' && b.source ? (isSuper(req) ? 'VERIFIED_OFFICIAL' : 'RECENTLY_UPDATED') : 'PENDING_VERIFICATION';
  const row = await one(
    `INSERT INTO festivals (slug, name, temple_id, city_id, state_id, start_date, end_date, date_status, description, special_timings, source, source_url, verification_status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [`${slugify(b.name)}-${b.startDate.slice(0, 4)}-${Date.now().toString(36)}`, b.name, b.templeId ?? null, t?.city_id ?? null, t?.state_id ?? null, b.startDate, b.endDate ?? null, b.dateStatus, b.description, b.specialTimings ?? null, b.source ?? null, b.sourceUrl || null, status, req.user!.id],
  );
  await logActivity(req.user!.id, 'FESTIVAL_CREATED', 'festival', row.id);
  res.status(201).json({ festival: row });
});

adminRouter.put('/festivals/:id', validate({ params: idParam, body: festBody }), async (req, res) => {
  const f = await one('SELECT * FROM festivals WHERE id = $1', [req.valid.params.id]);
  if (!f) throw notFound('Festival not found');
  if (f.temple_id) await assertTempleAccess(req.user!, f.temple_id);
  else if (!isSuper(req)) throw forbidden();
  const b = req.valid.body;
  if (b.templeId && b.templeId !== f.temple_id) await assertTempleAccess(req.user!, b.templeId);
  const status = b.dateStatus === 'CONFIRMED' && b.source ? (isSuper(req) ? 'VERIFIED_OFFICIAL' : 'RECENTLY_UPDATED') : 'PENDING_VERIFICATION';
  const row = await one(
    `UPDATE festivals SET name=$2, temple_id=$3, start_date=$4, end_date=$5, date_status=$6, description=$7, special_timings=$8, source=$9, source_url=$10,
       verification_status=$11, updated_at=now() WHERE id=$1 RETURNING *`,
    [f.id, b.name, b.templeId ?? f.temple_id, b.startDate, b.endDate ?? null, b.dateStatus, b.description, b.specialTimings ?? null, b.source ?? null, b.sourceUrl || null, status],
  );
  // Let people who saved this festival know it changed.
  const savers = await query('SELECT user_id FROM festival_reminders WHERE festival_id = $1', [f.id]);
  for (const s of savers) await notify(s.user_id, `${b.name} was updated`, `Dates: ${b.startDate}${b.endDate ? ` → ${b.endDate}` : ''} (${b.dateStatus.toLowerCase().replace('_', ' ')})`, '/festivals');
  res.json({ festival: row });
});

adminRouter.delete('/festivals/:id', validate({ params: idParam }), async (req, res) => {
  const f = await one('SELECT * FROM festivals WHERE id = $1', [req.valid.params.id]);
  if (!f) throw notFound('Festival not found');
  if (f.temple_id) await assertTempleAccess(req.user!, f.temple_id);
  else if (!isSuper(req)) throw forbidden();
  await query('DELETE FROM festivals WHERE id = $1', [f.id]);
  res.json({ ok: true });
});

// ------------------------------------------------------------------ Reports about assigned temples
adminRouter.get('/reports', async (req, res) => {
  const rows = await query(
    `SELECT r.*, t.name AS temple_name, split_part(u.full_name,' ',1) AS reporter, rb.full_name AS responded_by_name
       FROM reports r LEFT JOIN temples t ON t.id = r.temple_id LEFT JOIN users u ON u.id = r.user_id LEFT JOIN users rb ON rb.id = r.responded_by
      WHERE $1::boolean OR r.temple_id IN (SELECT temple_id FROM admin_assignments WHERE user_id = $2)
      ORDER BY (r.status IN ('RESOLVED','DISMISSED')), r.created_at DESC LIMIT 200`,
    [isSuper(req), req.user!.id],
  );
  res.json({ reports: rows });
});

adminRouter.post(
  '/reports/:id/respond',
  validate({ params: idParam, body: z.object({ response: z.string().trim().min(2).max(2000), status: z.enum(['IN_REVIEW', 'RESOLVED']) }) }),
  async (req, res) => {
    const r = await one('SELECT * FROM reports WHERE id = $1', [req.valid.params.id]);
    if (!r) throw notFound('Report not found');
    if (!r.temple_id) {
      if (!isSuper(req)) throw forbidden();
    } else await assertTempleAccess(req.user!, r.temple_id);
    const row = await one(
      `UPDATE reports SET response = $2, status = $3, responded_by = $4, resolved_at = CASE WHEN $3 = 'RESOLVED' THEN now() ELSE NULL END WHERE id = $1 RETURNING *`,
      [r.id, req.valid.body.response, req.valid.body.status, req.user!.id],
    );
    if (r.user_id) await notify(r.user_id, 'Response to your report', req.valid.body.response.slice(0, 200), r.temple_id ? `/temples/${(await one('SELECT slug FROM temples WHERE id = $1', [r.temple_id]))?.slug}` : undefined);
    res.json({ report: row });
  },
);
