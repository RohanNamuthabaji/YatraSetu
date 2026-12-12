import { Router } from 'express';
import { z } from 'zod';
import { hasPostgis, one, pool, query } from '../db/pool.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { idParam, pagination, validate } from '../middleware/common.js';
import { notFound } from '../utils/errors.js';
import { haversineSql } from '../utils/geo.js';
import { ENTITY_TABLES, logActivity, notifyRole, recordVerificationEvent } from '../services/core.js';
import { getTempleFull, nearbyTemples, TEMPLE_CARD_SELECT, TEMPLE_FROM } from '../services/temples.js';
import { directionLinks } from '../providers/maps.js';

export const geoRouter = Router();
export const templesRouter = Router();

// ------------------------------------------------------------------ States & cities
geoRouter.get('/states', async (_req, res) => {
  const rows = await query(
    `SELECT s.id, s.name, s.slug, s.code, s.kind, s.region, s.description,
            (SELECT count(*) FROM cities c WHERE c.state_id = s.id) AS city_count,
            (SELECT count(*) FROM temples t JOIN cities c ON c.id = t.city_id WHERE c.state_id = s.id AND t.is_published) AS temple_count
       FROM states s ORDER BY s.name`,
  );
  res.json({ states: rows });
});

geoRouter.get('/states/:slug', async (req, res) => {
  const state = await one('SELECT * FROM states WHERE slug = $1', [req.params.slug]);
  if (!state) throw notFound('State not found');
  const cities = await query(
    `SELECT c.id, c.name, c.slug, c.latitude, c.longitude, c.description,
            (SELECT count(*) FROM temples t WHERE t.city_id = c.id AND t.is_published) AS temple_count
       FROM cities c WHERE c.state_id = $1 ORDER BY c.name`,
    [state.id],
  );
  res.json({ state, cities });
});

geoRouter.get('/cities', validate({ query: z.object({ state: z.string().max(80).optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT c.id, c.name, c.slug, c.latitude, c.longitude, s.name AS state_name, s.slug AS state_slug,
            (SELECT count(*) FROM temples t WHERE t.city_id = c.id AND t.is_published) AS temple_count
       FROM cities c JOIN states s ON s.id = c.state_id WHERE ($1::text IS NULL OR s.slug = $1) ORDER BY c.name`,
    [req.valid.query.state ?? null],
  );
  res.json({ cities: rows });
});

geoRouter.get('/cities/:stateSlug/:citySlug', async (req, res) => {
  const city = await one(
    `SELECT c.*, s.name AS state_name, s.slug AS state_slug FROM cities c JOIN states s ON s.id = c.state_id WHERE s.slug = $1 AND c.slug = $2`,
    [req.params.stateSlug, req.params.citySlug],
  );
  if (!city) throw notFound('City not found');
  delete city.geom;
  res.json({ city });
});

geoRouter.get('/deities', async (_req, res) => {
  const rows = await query(`SELECT tag, count(*) AS temple_count FROM temples, unnest(deity_tags) AS tag WHERE is_published GROUP BY tag ORDER BY temple_count DESC, tag`);
  res.json({ deities: rows });
});

// ------------------------------------------------------------------ Temple search
const VSTATUS = ['VERIFIED_OFFICIAL', 'RECENTLY_UPDATED', 'PENDING_VERIFICATION', 'REPORTED_OUTDATED'] as const;
const boolish = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  state: z.string().max(80).optional(),
  city: z.string().max(80).optional(),
  deity: z.string().trim().max(60).optional(),
  family: boolish,
  elderly: boolish,
  wheelchair: boolish,
  facilities: z.string().max(200).optional(), // comma separated facility codes
  verification: z.string().max(200).optional(), // comma separated statuses
  verifiedOnly: boolish,
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(3000).default(100),
  sort: z.enum(['popular', 'name', 'distance', 'rating']).default('popular'),
  ...pagination,
});

templesRouter.get('/', optionalAuth, validate({ query: listQuery }), async (req, res) => {
  const f = req.valid.query;
  const where: string[] = ['t.is_published'];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.q) {
    const like = p(`%${f.q.toLowerCase()}%`);
    const ts = p(f.q);
    where.push(`(t.search_vector @@ plainto_tsquery('simple', ${ts}) OR lower(t.name) LIKE ${like} OR lower(coalesce(t.alt_names,'')) LIKE ${like}
                 OR lower(t.main_deity) LIKE ${like} OR lower(c.name) LIKE ${like} OR lower(s.name) LIKE ${like})`);
  }
  if (f.state) where.push(`s.slug = ${p(f.state)}`);
  if (f.city) where.push(`c.slug = ${p(f.city)}`);
  if (f.deity) {
    const d = f.deity.toLowerCase();
    where.push(`(${p(d)} = ANY(t.deity_tags) OR lower(t.main_deity) LIKE ${p(`%${d}%`)})`);
  }
  if (f.family) where.push('t.family_friendly');
  if (f.elderly) where.push('t.elderly_friendly');
  if (f.wheelchair) where.push(`t.wheelchair_access IN ('YES','PARTIAL')`);
  if (f.facilities) {
    const list = f.facilities.split(',').map((s: string) => s.trim().toUpperCase()).filter(Boolean);
    for (const fac of list) {
      const verifiedClause = f.verifiedOnly ? ` AND tf.verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED')` : '';
      where.push(`EXISTS (SELECT 1 FROM temple_facilities tf WHERE tf.temple_id = t.id AND tf.facility = ${p(fac)} AND tf.availability = 'AVAILABLE'${verifiedClause})`);
    }
  }
  if (f.verification) {
    const list = f.verification.split(',').map((s: string) => s.trim()).filter((s: string) => (VSTATUS as readonly string[]).includes(s));
    if (list.length) where.push(`t.verification_status = ANY(${p(list)}::text[])`);
  }
  if (f.verifiedOnly && !f.facilities) where.push(`t.verification_status IN ('VERIFIED_OFFICIAL','RECENTLY_UPDATED')`);

  let distanceSel = 'NULL::numeric AS distance_km';
  const hasLoc = f.lat !== undefined && f.lng !== undefined;
  if (hasLoc) {
    const lat = p(f.lat);
    const lng = p(f.lng);
    if (await hasPostgis()) {
      distanceSel = `round((ST_Distance(t.geom, ST_SetSRID(ST_MakePoint(${lng}, ${lat}),4326)::geography) / 1000)::numeric, 1) AS distance_km`;
      where.push(`ST_DWithin(t.geom, ST_SetSRID(ST_MakePoint(${lng}, ${lat}),4326)::geography, ${p(f.radiusKm)} * 1000)`);
    } else {
      distanceSel = `round(${haversineSql(lat, lng)}::numeric, 1) AS distance_km`;
      where.push(`${haversineSql(lat, lng)} <= ${p(f.radiusKm)}`);
    }
  }
  const order =
    f.sort === 'name' ? 'name ASC'
      : f.sort === 'distance' && hasLoc ? 'distance_km ASC'
        : f.sort === 'rating' ? 'avg_rating DESC NULLS LAST, view_count DESC'
          : 'view_count DESC, name ASC';

  const whereSql = where.join(' AND ');
  const total = (await one(`SELECT count(*) AS n ${TEMPLE_FROM} WHERE ${whereSql}`, params))!.n;
  const offset = (f.page - 1) * f.pageSize;
  const rows = await query(
    `SELECT * FROM (SELECT ${TEMPLE_CARD_SELECT}, ${distanceSel} ${TEMPLE_FROM} WHERE ${whereSql}) x ORDER BY ${order} LIMIT ${p(f.pageSize)} OFFSET ${p(offset)}`,
    params,
  );
  if (f.q) logActivity(req.user?.id, 'SEARCH', null, null, { q: f.q, results: total });
  res.json({ temples: rows, total, page: f.page, pageSize: f.pageSize, totalPages: Math.ceil(total / f.pageSize) });
});

templesRouter.get('/featured', async (_req, res) => {
  const rows = await query(`SELECT ${TEMPLE_CARD_SELECT} ${TEMPLE_FROM} WHERE t.is_published ORDER BY t.view_count DESC LIMIT 8`);
  res.json({ temples: rows });
});

templesRouter.get(
  '/nearby',
  validate({ query: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), radiusKm: z.coerce.number().min(1).max(1000).default(50) }) }),
  async (req, res) => {
    const { lat, lng, radiusKm } = req.valid.query;
    res.json({ temples: await nearbyTemples(lat, lng, radiusKm, undefined, 20), method: (await hasPostgis()) ? 'postgis' : 'haversine' });
  },
);

templesRouter.get('/:slug', optionalAuth, async (req, res) => {
  const temple = await getTempleFull(String(req.params.slug));
  if (!temple || (!temple.is_published && req.user?.role !== 'SUPER_ADMIN')) throw notFound('Temple not found');
  await query('UPDATE temples SET view_count = view_count + 1 WHERE id = $1', [temple.id]);
  logActivity(req.user?.id, 'VIEW_TEMPLE', 'temple', temple.id);
  let personal = null;
  if (req.user) {
    personal = await one(
      `SELECT EXISTS (SELECT 1 FROM saved_temples WHERE user_id = $1 AND temple_id = $2) AS saved,
              (SELECT visited_on FROM visited_temples WHERE user_id = $1 AND temple_id = $2) AS visited_on,
              (SELECT row_to_json(r) FROM (SELECT rating, comment FROM reviews WHERE user_id = $1 AND temple_id = $2) r) AS my_review`,
      [req.user.id, temple.id],
    );
  }
  res.json({ temple, personal, directions: directionLinks({ lat: temple.latitude, lng: temple.longitude, name: temple.name }) });
});

templesRouter.get('/:id/reviews', validate({ params: idParam }), async (req, res) => {
  const rows = await query(
    `SELECT r.id, r.rating, r.comment, r.created_at, split_part(u.full_name, ' ', 1) AS author
       FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.temple_id = $1 AND r.status = 'VISIBLE' ORDER BY r.created_at DESC LIMIT 50`,
    [req.valid.params.id],
  );
  res.json({ reviews: rows });
});

templesRouter.post(
  '/:id/reviews',
  requireAuth,
  validate({ params: idParam, body: z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }) }),
  async (req, res) => {
    const { id } = req.valid.params;
    if (!(await one('SELECT 1 FROM temples WHERE id = $1', [id]))) throw notFound('Temple not found');
    const row = await one(
      `INSERT INTO reviews (temple_id, user_id, rating, comment) VALUES ($1,$2,$3,$4)
       ON CONFLICT (temple_id, user_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, status = 'VISIBLE', updated_at = now()
       RETURNING *`,
      [id, req.user!.id, req.valid.body.rating, req.valid.body.comment ?? null],
    );
    await logActivity(req.user!.id, 'REVIEW', 'temple', id);
    res.status(201).json({ review: row });
  },
);

// Save / visited toggles
templesRouter.put('/:id/save', requireAuth, validate({ params: idParam }), async (req, res) => {
  await query('INSERT INTO saved_temples (user_id, temple_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user!.id, req.valid.params.id]);
  await logActivity(req.user!.id, 'SAVE_TEMPLE', 'temple', req.valid.params.id);
  res.json({ saved: true });
});
templesRouter.delete('/:id/save', requireAuth, validate({ params: idParam }), async (req, res) => {
  await query('DELETE FROM saved_temples WHERE user_id = $1 AND temple_id = $2', [req.user!.id, req.valid.params.id]);
  res.json({ saved: false });
});
templesRouter.put(
  '/:id/visited',
  requireAuth,
  validate({ params: idParam, body: z.object({ visitedOn: z.string().date().optional(), notes: z.string().max(500).optional() }) }),
  async (req, res) => {
    await query(
      `INSERT INTO visited_temples (user_id, temple_id, visited_on, notes) VALUES ($1,$2,coalesce($3::date, CURRENT_DATE),$4)
       ON CONFLICT (user_id, temple_id) DO UPDATE SET visited_on = EXCLUDED.visited_on, notes = EXCLUDED.notes`,
      [req.user!.id, req.valid.params.id, req.valid.body.visitedOn ?? null, req.valid.body.notes ?? null],
    );
    await logActivity(req.user!.id, 'MARK_VISITED', 'temple', req.valid.params.id);
    res.json({ visited: true });
  },
);
templesRouter.delete('/:id/visited', requireAuth, validate({ params: idParam }), async (req, res) => {
  await query('DELETE FROM visited_temples WHERE user_id = $1 AND temple_id = $2', [req.user!.id, req.valid.params.id]);
  res.json({ visited: false });
});

// Report outdated / incorrect information (Module 20)
templesRouter.post(
  '/:id/reports',
  requireAuth,
  validate({
    params: idParam,
    body: z.object({
      entityType: z.enum(['TEMPLE', 'TIMING', 'RULE', 'FACILITY', 'FESTIVAL', 'REVIEW', 'OTHER']),
      entityId: z.number().int().positive().optional(),
      reason: z.enum(['OUTDATED', 'INCORRECT', 'INAPPROPRIATE', 'SAFETY', 'OTHER']),
      details: z.string().trim().min(5).max(2000),
    }),
  }),
  async (req, res) => {
    const templeId = req.valid.params.id;
    const b = req.valid.body;
    const temple = await one('SELECT id, name FROM temples WHERE id = $1', [templeId]);
    if (!temple) throw notFound('Temple not found');
    const entityId = b.entityType === 'TEMPLE' ? templeId : b.entityId ?? null;
    const table = ENTITY_TABLES[b.entityType];
    // Make sure the entity belongs to this temple.
    if (table && b.entityType !== 'TEMPLE' && entityId) {
      if (!(await one(`SELECT 1 FROM ${table} WHERE id = $1 AND temple_id = $2`, [entityId, templeId]))) throw notFound('Item not found for this temple');
    }
    const report = await one(
      `INSERT INTO reports (temple_id, user_id, entity_type, entity_id, reason, details) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [templeId, req.user!.id, b.entityType, entityId, b.reason, b.details],
    );
    // Outdated/incorrect reports flag the record so other users see a warning until an admin reviews it.
    if (table && entityId && ['OUTDATED', 'INCORRECT'].includes(b.reason)) {
      const cur = await one(`SELECT verification_status FROM ${table} WHERE id = $1`, [entityId]);
      if (cur && cur.verification_status !== 'REPORTED_OUTDATED') {
        await query(`UPDATE ${table} SET verification_status = 'REPORTED_OUTDATED' WHERE id = $1`, [entityId]);
        await recordVerificationEvent(pool, {
          templeId, entityType: b.entityType, entityId, action: 'REPORTED', from: cur.verification_status, to: 'REPORTED_OUTDATED', actorId: req.user!.id, note: `Report #${report.id}`,
        });
      }
    }
    await logActivity(req.user!.id, 'REPORT', 'temple', templeId, { reason: b.reason });
    await notifyRole('TEMPLE_ADMIN', 'New information report', `A visitor reported ${b.reason.toLowerCase()} information for ${temple.name}.`, '/admin', templeId);
    await notifyRole('SUPER_ADMIN', 'New information report', `${temple.name}: ${b.details.slice(0, 120)}`, '/super-admin?tab=reports');
    res.status(201).json({ report });
  },
);
