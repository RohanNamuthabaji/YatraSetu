import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { directionLinks, liveNearby, route, type NearbyCategory } from '../providers/maps.js';
import { haversineSql } from '../utils/geo.js';
import { logActivity } from '../services/core.js';
import { nearbyTemples } from '../services/temples.js';

export const mapsRouter = Router();
export const safetyRouter = Router();
export const guidesRouter = Router();

// ------------------------------------------------------------------ Maps & transport
const latlng = { lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) };

mapsRouter.get('/markers', async (_req, res) => {
  const rows = await query(
    `SELECT t.id, t.slug, t.name, t.main_deity, t.latitude, t.longitude, t.verification_status, t.art_style, c.name AS city_name, s.name AS state_name
       FROM temples t JOIN cities c ON c.id = t.city_id JOIN states s ON s.id = c.state_id WHERE t.is_published`,
  );
  res.json({ temples: rows });
});

mapsRouter.get(
  '/nearby',
  optionalAuth,
  validate({
    query: z.object({
      ...latlng,
      category: z.enum(['HOSPITAL', 'POLICE', 'ATM', 'HOTEL', 'RESTAURANT', 'TEMPLE', 'PHARMACY', 'TOILETS']),
      radiusM: z.coerce.number().int().min(200).max(20000).default(3000),
    }),
  }),
  async (req, res) => {
    const { lat, lng, category, radiusM } = req.valid.query;
    const curated = category === 'TEMPLE'
      ? (await nearbyTemples(lat, lng, radiusM / 1000, undefined, 20)).map((t: any) => ({ name: t.name, category: 'TEMPLE', latitude: t.latitude, longitude: t.longitude, distanceKm: Number(t.distance_km), source: 'YatraSetu database', slug: t.slug, verification_status: t.verification_status }))
      : (await query(
          `SELECT name, category, latitude, longitude, address, phone, source, verification_status, round(${haversineSql('$1', '$2', 'p')}::numeric, 1) AS distance_km
             FROM places p WHERE category = $3 AND ${haversineSql('$1', '$2', 'p')} <= $4 / 1000.0 ORDER BY distance_km LIMIT 20`,
          [lat, lng, category === 'HOSPITAL' ? 'HOSPITAL' : category, radiusM],
        )).map((p: any) => ({ ...p, distanceKm: Number(p.distance_km), source: `YatraSetu database (${p.verification_status})` }));
    const live = await liveNearby(lat, lng, category as NearbyCategory, radiusM);
    const google = `https://www.google.com/maps/search/${encodeURIComponent(category.toLowerCase())}/@${lat},${lng},15z`;
    logActivity(req.user?.id, 'NEARBY_SEARCH', null, null, { category });
    res.json({
      curated,
      live: live.places,
      liveSource: live.source,
      liveError: live.error ?? null,
      fallbackSearchUrl: google,
      notice: 'Places from OpenStreetMap are community-maintained and may be incomplete or outdated. In an emergency dial 112.',
    });
  },
);

mapsRouter.get(
  '/route',
  validate({ query: z.object({ fromLat: latlng.lat, fromLng: latlng.lng, toLat: latlng.lat, toLng: latlng.lng, name: z.string().max(120).default('Destination') }) }),
  async (req, res) => {
    const q = req.valid.query;
    const r = await route({ lat: q.fromLat, lng: q.fromLng }, { lat: q.toLat, lng: q.toLng });
    res.json({ route: r, links: directionLinks({ lat: q.toLat, lng: q.toLng, name: q.name }, { lat: q.fromLat, lng: q.fromLng }) });
  },
);

mapsRouter.get('/links', validate({ query: z.object({ ...latlng, name: z.string().max(120).default('Destination') }) }), async (req, res) => {
  res.json(directionLinks({ lat: req.valid.query.lat, lng: req.valid.query.lng, name: req.valid.query.name }));
});

// ------------------------------------------------------------------ Safety
safetyRouter.get('/emergency-contacts', async (_req, res) => {
  const rows = await query(
    `SELECT e.id, e.name, e.number, e.description, e.scope, e.source, e.source_url, e.verification_status, s.name AS state_name, t.name AS temple_name
       FROM emergency_contacts e LEFT JOIN states s ON s.id = e.state_id LEFT JOIN temples t ON t.id = e.temple_id ORDER BY e.scope, e.sort_order`,
  );
  res.json({ contacts: rows });
});

const SUSPICIOUS_TLDS = new Set(['xyz', 'top', 'online', 'site', 'shop', 'click', 'buzz', 'live', 'icu', 'rest', 'monster', 'cfd', 'sbs', 'lol', 'store', 'website', 'space', 'fun']);
const RISK_WORDS = ['vip', 'darshan-ticket', 'darshanticket', 'instant', 'booking', 'donate', 'donation', 'helicopter', 'heli', 'prasad-online', 'pass', 'quick', 'free'];

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

safetyRouter.post('/is-official', optionalAuth, validate({ body: z.object({ value: z.string().trim().min(2).max(300) }) }), async (req, res) => {
  const raw = req.valid.body.value;
  const registry = await query(
    `SELECT o.id, o.name, o.kind, o.value, o.verification_status, o.notes, t.name AS temple_name, t.slug AS temple_slug
       FROM official_sources o LEFT JOIN temples t ON t.id = o.temple_id`,
  );
  const flags: string[] = [];
  let kind: 'DOMAIN' | 'PHONE' | 'UPI' | 'UNKNOWN' = 'UNKNOWN';
  let normalised = raw.toLowerCase();

  if (/^[\w.-]+@[a-z]+$/i.test(raw) && !raw.includes('.', raw.indexOf('@'))) {
    kind = 'UPI';
  } else if (/^[+\d\s()-]{3,}$/.test(raw)) {
    kind = 'PHONE';
    normalised = raw.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  } else {
    try {
      const url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
      kind = 'DOMAIN';
      normalised = url.hostname.replace(/^www\./, '').toLowerCase();
      if (/^http:\/\//i.test(raw)) flags.push('The link uses http:// instead of https:// — payment or login pages should always be https.');
      if (/^\d+\.\d+\.\d+\.\d+$/.test(normalised)) flags.push('The address is a raw IP number, not a named website.');
      if (normalised.startsWith('xn--') || normalised.includes('.xn--')) flags.push('The domain uses special (punycode) characters that can imitate real names.');
    } catch {
      kind = 'UNKNOWN';
    }
  }

  let match: any = null;
  const similar: any[] = [];
  if (kind === 'DOMAIN') {
    match = registry.find((r) => ['WEBSITE', 'BOOKING', 'DONATION', 'GOVERNMENT'].includes(r.kind) && (normalised === r.value || normalised.endsWith(`.${r.value}`)));
    if (!match) {
      const tld = normalised.split('.').pop() ?? '';
      if (SUSPICIOUS_TLDS.has(tld)) flags.push(`The ".${tld}" ending is frequently used by short-lived websites.`);
      if ((normalised.match(/-/g) ?? []).length >= 2) flags.push('The domain contains several hyphens, common in look-alike sites.');
      const hits = RISK_WORDS.filter((w) => normalised.includes(w));
      if (hits.length) flags.push(`Contains words often used by unofficial booking/donation sites: ${hits.join(', ')}.`);
      for (const r of registry.filter((x) => x.kind !== 'HELPLINE')) {
        const core = r.value.split('.')[0];
        const dist = levenshtein(normalised.split('.')[0], core);
        if ((dist > 0 && dist <= 2) || (core.length >= 5 && normalised.includes(core))) similar.push({ name: r.name, value: r.value, temple_name: r.temple_name });
      }
    }
  } else if (kind === 'PHONE') {
    match = registry.find((r) => r.kind === 'HELPLINE' && r.value.replace(/\D/g, '') === normalised);
  } else if (kind === 'UPI') {
    flags.push('YatraSetu does not keep a list of official UPI IDs. Donate only via payment links on the temple’s official website or at temple counters, and check the payee name shown in your UPI app.');
  }

  let verdict: 'LISTED_VERIFIED' | 'LISTED_PENDING' | 'LOOKALIKE' | 'NOT_LISTED' | 'CANNOT_CHECK';
  if (match) verdict = match.verification_status === 'VERIFIED_OFFICIAL' ? 'LISTED_VERIFIED' : 'LISTED_PENDING';
  else if (similar.length) verdict = 'LOOKALIKE';
  else if (kind === 'UNKNOWN' || kind === 'UPI') verdict = 'CANNOT_CHECK';
  else verdict = 'NOT_LISTED';

  logActivity(req.user?.id, 'OFFICIAL_CHECK', null, null, { verdict });
  res.json({
    input: raw,
    kind,
    normalised,
    verdict,
    match,
    similar: similar.slice(0, 3),
    flags,
    disclaimer: 'This check compares against YatraSetu’s registry of known official sources. "Not listed" does not prove a site is fraudulent, and "listed" entries awaiting verification have not yet been confirmed by an administrator. When in doubt, use the temple’s official counters or call the tourist helpline 1363.',
  });
});

safetyRouter.get('/registry', async (_req, res) => {
  const rows = await query(
    `SELECT o.name, o.kind, o.value, o.verification_status, t.name AS temple_name, t.slug AS temple_slug FROM official_sources o LEFT JOIN temples t ON t.id = o.temple_id ORDER BY o.kind, o.name`,
  );
  res.json({ sources: rows });
});

// ------------------------------------------------------------------ Guides (safety, scams, payments, etiquette) & food
guidesRouter.get('/', validate({ query: z.object({ category: z.string().max(20).optional() }) }), async (req, res) => {
  const rows = await query(`SELECT * FROM guide_articles WHERE ($1::text IS NULL OR category = $1) ORDER BY sort_order`, [req.valid.query.category ?? null]);
  res.json({ guides: rows });
});

guidesRouter.get('/food', validate({ query: z.object({ q: z.string().max(80).optional(), diet: z.string().max(20).optional() }) }), async (req, res) => {
  const rows = await query(
    `SELECT * FROM food_items WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR coalesce(local_names,'') ILIKE '%' || $1 || '%' OR coalesce(common_ingredients,'') ILIKE '%' || $1 || '%')
       AND ($2::text IS NULL OR diet = $2) ORDER BY name`,
    [req.valid.query.q ?? null, req.valid.query.diet ?? null],
  );
  res.json({ foods: rows, disclaimer: 'Ingredients vary by cook and region. YatraSetu cannot guarantee that any dish is free of allergens — always ask and, for severe allergies, carry your own medication.' });
});

/** Bundle for "Offline Yatra Mode": everything needed to work without a connection. */
guidesRouter.get('/offline-bundle', validate({ query: z.object({ lang: z.string().max(5).default('hi') }) }), async (req, res) => {
  const [phrases, emergency, guides] = await Promise.all([
    query(`SELECT p.id, p.english, p.category, t.text, t.phonetic FROM phrases p JOIN phrase_translations t ON t.phrase_id = p.id AND t.language_code = $1 ORDER BY p.sort_order`, [req.valid.query.lang]),
    query(`SELECT name, number, description, verification_status, source FROM emergency_contacts ORDER BY sort_order`),
    query(`SELECT slug, category, title, summary, points FROM guide_articles ORDER BY sort_order`),
  ]);
  res.json({ generatedAt: new Date().toISOString(), lang: req.valid.query.lang, phrases, emergency, guides });
});
