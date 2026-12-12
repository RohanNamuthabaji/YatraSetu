import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { forbidden, notFound } from '../utils/errors.js';
import { generatePlan, type PlanItem } from '../services/planner.js';
import { logActivity } from '../services/core.js';
import { getAIProvider } from '../providers/ai.js';

export const itinerariesRouter = Router();

const planInput = z.object({
  destination: z.string().trim().min(2).max(120),
  startLocation: z.string().trim().max(120).optional().nullable(),
  startDate: z.string().date().optional().nullable(),
  days: z.number().int().min(1).max(14),
  travellers: z.number().int().min(1).max(50).default(1),
  budget: z.enum(['ECONOMY', 'MODERATE', 'PREMIUM']).optional().nullable(),
  travelGroup: z.enum(['SOLO', 'FRIENDS', 'FAMILY']).optional().nullable(),
  withChildren: z.boolean().optional(),
  withElderly: z.boolean().optional(),
  wheelchair: z.boolean().optional(),
  pace: z.enum(['RELAXED', 'BALANCED', 'PACKED']).optional(),
  includeAttractions: z.boolean().optional(),
  preferredTempleIds: z.array(z.number().int().positive()).max(20).optional(),
});

const itemSchema = z.object({
  day_number: z.number().int().min(1).max(30),
  position: z.number().int().min(0).optional(),
  item_type: z.enum(['TEMPLE', 'ATTRACTION', 'MEAL', 'REST', 'TRAVEL', 'CUSTOM']),
  temple_id: z.number().int().positive().nullable().optional(),
  place_name: z.string().trim().min(1).max(200),
  start_time: z.string().max(10).nullable().optional(),
  duration_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  distance_km_estimate: z.number().min(0).max(5000).nullable().optional(),
  transport_suggestion: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

/** Preview only — nothing is saved. */
itinerariesRouter.post('/generate', validate({ body: planInput }), async (req, res) => {
  const plan = await generatePlan(req.valid.body);
  let aiTips: string | null = null;
  const ai = getAIProvider();
  if (ai) {
    try {
      aiTips = await ai.complete(
        'You are Yatra AI. Give 4 short practical bullet tips for this pilgrimage plan. Do not invent timings, prices or contacts. Mention that timings must be verified.',
        [{ role: 'user', content: JSON.stringify({ input: req.valid.body, plan: plan.items.map((i) => ({ day: i.day_number, type: i.item_type, name: i.place_name })) }) }],
        400,
      );
    } catch {
      aiTips = null;
    }
  }
  res.json({ plan, aiTips, generatedBy: ai ? `RULES+${ai.name.toUpperCase()}` : 'RULES' });
});

async function ownItinerary(id: string, userId: string) {
  const it = await one('SELECT * FROM itineraries WHERE id = $1', [id]);
  if (!it) throw notFound('Itinerary not found');
  if (it.user_id !== userId) throw forbidden();
  return it;
}

async function loadItems(id: string) {
  return query(
    `SELECT i.*, t.slug AS temple_slug, t.latitude, t.longitude, t.verification_status AS temple_verification
       FROM itinerary_items i LEFT JOIN temples t ON t.id = i.temple_id WHERE i.itinerary_id = $1 ORDER BY day_number, position, id`,
    [id],
  );
}

async function replaceItems(client: any, itineraryId: string, items: Partial<PlanItem>[]) {
  await client.query('DELETE FROM itinerary_items WHERE itinerary_id = $1', [itineraryId]);
  const counters = new Map<number, number>();
  for (const it of items) {
    const pos = counters.get(it.day_number!) ?? 0;
    counters.set(it.day_number!, pos + 1);
    await client.query(
      `INSERT INTO itinerary_items (itinerary_id, day_number, position, item_type, temple_id, place_name, start_time, duration_minutes, distance_km_estimate, transport_suggestion, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [itineraryId, it.day_number, pos, it.item_type, it.temple_id ?? null, it.place_name, it.start_time ?? null, it.duration_minutes ?? null, it.distance_km_estimate ?? null, it.transport_suggestion ?? null, it.notes ?? null],
    );
  }
}

itinerariesRouter.get('/', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT i.id, i.title, i.destination, i.start_date, i.days, i.travellers, i.travel_group, i.share_token IS NOT NULL AS shared, i.created_at, i.updated_at,
            (SELECT count(*) FROM itinerary_items x WHERE x.itinerary_id = i.id AND x.item_type = 'TEMPLE') AS temple_count
       FROM itineraries i WHERE i.user_id = $1 ORDER BY i.start_date NULLS LAST, i.created_at DESC`,
    [req.user!.id],
  );
  res.json({ itineraries: rows });
});

itinerariesRouter.post(
  '/',
  requireAuth,
  validate({
    body: planInput.extend({
      title: z.string().trim().min(2).max(150),
      notes: z.string().max(2000).optional().nullable(),
      items: z.array(itemSchema).max(200).optional(),
      generatedBy: z.string().max(40).optional(),
    }),
  }),
  async (req, res) => {
    const b = req.valid.body;
    const items = b.items ?? (await generatePlan(b)).items;
    const id = await tx(async (c) => {
      const row = (await c.query(
        `INSERT INTO itineraries (user_id, title, start_location, destination, start_date, days, travellers, budget, travel_group, preferences, notes, generated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [req.user!.id, b.title, b.startLocation ?? null, b.destination, b.startDate ?? null, b.days, b.travellers, b.budget ?? null, b.travelGroup ?? null,
          JSON.stringify({ withChildren: !!b.withChildren, withElderly: !!b.withElderly, wheelchair: !!b.wheelchair, pace: b.pace ?? 'BALANCED', includeAttractions: b.includeAttractions !== false }),
          b.notes ?? null, b.generatedBy ?? 'RULES'],
      )).rows[0];
      await replaceItems(c, row.id, items);
      return row.id as string;
    });
    await logActivity(req.user!.id, 'PLAN_CREATED', 'itinerary', id, { destination: b.destination, days: b.days });
    res.status(201).json({ itinerary: await one('SELECT * FROM itineraries WHERE id = $1', [id]), items: await loadItems(id) });
  },
);

itinerariesRouter.get('/shared/:token', async (req, res) => {
  const it = await one(
    `SELECT i.id, i.title, i.destination, i.start_date, i.days, i.travellers, i.travel_group, i.notes, i.preferences, split_part(u.full_name,' ',1) AS owner
       FROM itineraries i JOIN users u ON u.id = i.user_id WHERE i.share_token = $1`,
    [req.params.token],
  );
  if (!it) throw notFound('This shared itinerary does not exist or sharing was turned off');
  res.json({ itinerary: it, items: await loadItems(it.id) });
});

itinerariesRouter.get('/:id', requireAuth, validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res) => {
  const it = await ownItinerary(req.valid.params.id, req.user!.id);
  res.json({ itinerary: it, items: await loadItems(it.id) });
});

itinerariesRouter.put(
  '/:id',
  requireAuth,
  validate({
    params: z.object({ id: z.string().uuid() }),
    body: z.object({
      title: z.string().trim().min(2).max(150).optional(),
      startDate: z.string().date().nullable().optional(),
      days: z.number().int().min(1).max(30).optional(),
      travellers: z.number().int().min(1).max(50).optional(),
      notes: z.string().max(2000).nullable().optional(),
      items: z.array(itemSchema).max(200).optional(),
    }),
  }),
  async (req, res) => {
    const it = await ownItinerary(req.valid.params.id, req.user!.id);
    const b = req.valid.body;
    const maxDay = b.items?.reduce((m: number, i: { day_number: number }) => Math.max(m, i.day_number), 0) ?? 0;
    await tx(async (c) => {
      await c.query(
        `UPDATE itineraries SET title = coalesce($2,title), start_date = CASE WHEN $3::boolean THEN $4::date ELSE start_date END,
           days = greatest(coalesce($5, days), $6), travellers = coalesce($7, travellers), notes = CASE WHEN $8::boolean THEN $9 ELSE notes END, updated_at = now()
         WHERE id = $1`,
        [it.id, b.title ?? null, b.startDate !== undefined, b.startDate ?? null, b.days ?? null, maxDay, b.travellers ?? null, b.notes !== undefined, b.notes ?? null],
      );
      if (b.items) await replaceItems(c, it.id, b.items);
    });
    await logActivity(req.user!.id, 'PLAN_UPDATED', 'itinerary', it.id);
    res.json({ itinerary: await one('SELECT * FROM itineraries WHERE id = $1', [it.id]), items: await loadItems(it.id) });
  },
);

itinerariesRouter.delete('/:id', requireAuth, validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res) => {
  const it = await ownItinerary(req.valid.params.id, req.user!.id);
  await query('DELETE FROM itineraries WHERE id = $1', [it.id]);
  await logActivity(req.user!.id, 'PLAN_DELETED', 'itinerary', it.id);
  res.json({ ok: true });
});

itinerariesRouter.post(
  '/:id/share',
  requireAuth,
  validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ enabled: z.boolean() }) }),
  async (req, res) => {
    const it = await ownItinerary(req.valid.params.id, req.user!.id);
    const token = req.valid.body.enabled ? it.share_token ?? crypto.randomBytes(12).toString('base64url') : null;
    await query('UPDATE itineraries SET share_token = $2, updated_at = now() WHERE id = $1', [it.id, token]);
    res.json({ shareToken: token });
  },
);
