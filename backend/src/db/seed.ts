/**
 * Seeds the database with the YatraSetu demo dataset.
 * WARNING: clears all application data (users, temples, cases ...) before inserting.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import type pg from 'pg';
import { config } from '../config.js';
import { pool, tx } from './pool.js';
import { generatePlan } from '../services/planner.js';
import { generateCaseCode } from '../services/lostFound.js';

const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(config.seedsDir, f), 'utf8'));

export const DEMO_USERS = [
  { email: 'pilgrim@yatrasetu.dev', password: 'Pilgrim@123', name: 'Asha Menon (Demo Pilgrim)', role: 'USER', country: 'India', lang: 'en' },
  { email: 'traveller@yatrasetu.dev', password: 'Traveller@123', name: 'Emma Clarke (Demo Traveller)', role: 'USER', country: 'United Kingdom', lang: 'en' },
  { email: 'templeadmin@yatrasetu.dev', password: 'TempleAdmin@123', name: 'Ravi Shankar (Demo Temple Admin)', role: 'TEMPLE_ADMIN', country: 'India', lang: 'en' },
  { email: 'superadmin@yatrasetu.dev', password: 'SuperAdmin@123', name: 'Meera Iyer (Demo Super Admin)', role: 'SUPER_ADMIN', country: 'India', lang: 'en' },
] as const;

const DATA_TABLES = [
  'activity_log', 'notifications', 'ai_messages', 'ai_conversations', 'saved_phrases', 'phrase_translations', 'phrases', 'languages',
  'festival_reminders', 'festivals', 'itinerary_items', 'itineraries', 'saved_temples', 'visited_temples', 'lost_found_updates',
  'lost_found_cases', 'announcements', 'reviews', 'reports', 'change_requests', 'verification_events', 'admin_assignments',
  'official_sources', 'emergency_contacts', 'guide_articles', 'food_items', 'places', 'temple_images', 'temple_facilities',
  'temple_rules', 'temple_timings', 'temples', 'cities', 'states', 'user_preferences', 'users',
];

const FACILITIES = ['PARKING', 'RESTROOM', 'DRINKING_WATER', 'WHEELCHAIR', 'CLOAKROOM', 'PRASADAM', 'MEDICAL', 'WAITING_AREA', 'ELDER_ASSIST', 'LOCKER'];
const EDITORIAL = 'YatraSetu editorial summary of publicly available information (demo) — not confirmed by the temple authority';
const ILLUSTRATIVE = 'Illustrative demo value — not from an official source';

const daysFromNow = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function ins(c: pg.PoolClient, sql: string, params: unknown[]) {
  return (await c.query(sql, params)).rows[0];
}

export async function seed(log = console.log) {
  const geo = readJson('geography.json');
  const templesData = readJson('temples.json');
  const festivalsData = readJson('festivals.json');
  const phrasesData = readJson('phrases.json');
  const guidesData = readJson('guides.json');

  const ids = await tx(async (c) => {
    await c.query(`TRUNCATE ${DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`);

    // ---------- users
    const roleIds = Object.fromEntries((await c.query('SELECT id, name FROM roles')).rows.map((r) => [r.name, r.id]));
    const users: Record<string, string> = {};
    for (const u of DEMO_USERS) {
      const hash = await bcrypt.hash(u.password, 10);
      const row = await ins(c, `INSERT INTO users (email, password_hash, full_name, role_id, home_country, preferred_language) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [u.email, hash, u.name, roleIds[u.role], u.country, u.lang]);
      users[u.email] = row.id;
      await c.query(`INSERT INTO user_preferences (user_id, travel_types, phrase_language) VALUES ($1,$2,$3)`, [
        row.id, u.email.startsWith('pilgrim') ? ['FAMILY', 'ELDERLY'] : u.email.startsWith('traveller') ? ['SOLO', 'INTERNATIONAL'] : [], u.email.startsWith('traveller') ? 'hi' : 'ta',
      ]);
    }
    log(`[seed] ${DEMO_USERS.length} demo users`);

    // ---------- geography
    const stateIds: Record<string, number> = {};
    for (const s of geo.states) {
      stateIds[s.slug] = (await ins(c, `INSERT INTO states (name, slug, code, kind, region, description) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [s.name, s.slug, s.code, s.kind, s.region, s.description])).id;
    }
    const cityIds: Record<string, number> = {};
    for (const ct of geo.cities) {
      cityIds[ct.slug] = (await ins(c, `INSERT INTO cities (state_id, name, slug, latitude, longitude, description, food_notes, transport_notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [stateIds[ct.state], ct.name, ct.slug, ct.lat, ct.lng, ct.description, ct.food, ct.transport])).id;
    }
    log(`[seed] ${geo.states.length} states/UTs, ${geo.cities.length} cities`);

    // ---------- temples
    const templeIds: Record<string, number> = {};
    const popularity = [95, 40, 88, 60, 55, 50, 58, 52, 70, 45, 42, 93, 90, 80, 62, 85, 66, 48, 64, 75, 72, 46, 54, 50, 44, 68, 38, 41, 47];
    let n = 0;
    for (const t of templesData.temples) {
      const row = await ins(
        c,
        `INSERT INTO temples (slug, name, alt_names, main_deity, deity_tags, tradition, city_id, address, latitude, longitude, coordinates_note,
            short_description, description, history, significance, architecture, traditions, transport_info, best_time_to_visit,
            typical_visit_minutes, family_friendly, elderly_friendly, wheelchair_access, art_style, official_website, info_source, source_url,
            verification_status, view_count)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Approximate coordinates — verify on a map before navigation',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,'PENDING_VERIFICATION',$27)
         RETURNING id`,
        [t.slug, t.name, t.alt, t.deity, t.tags, t.tradition, cityIds[t.city], t.address, t.lat, t.lng, t.short, t.description, t.history, t.significance,
          t.architecture, t.traditions, t.transport, t.best, t.minutes, t.family, t.elderly, t.wheelchair, t.art, t.website ?? null, EDITORIAL, t.website ?? null, popularity[n++ % popularity.length] * 10],
      );
      const id = row.id;
      templeIds[t.slug] = id;
      let i = 0;
      for (const [kind, label, start, end, notes] of t.timings) {
        await c.query(`INSERT INTO temple_timings (temple_id, kind, label, start_time, end_time, notes, sort_order, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, kind, label, start, end, notes, i++, ILLUSTRATIVE]);
      }
      const rules: [string, string, string][] = [...t.rules];
      const has = (cat: string) => rules.some((r) => r[0] === cat);
      if (!has('FOOTWEAR')) rules.unshift(['FOOTWEAR', 'Remove footwear', 'Footwear must be removed before entering the temple premises. Use the footwear counter (usually free or a small fee).']);
      if (!has('DRESS_CODE')) rules.push(['DRESS_CODE', 'Modest clothing', 'Wear modest clothing that covers shoulders and knees.']);
      if (!has('PHOTOGRAPHY')) rules.push(['PHOTOGRAPHY', 'Photography', 'Photography inside the sanctum is usually not permitted. Follow posted signs and staff instructions.']);
      i = 0;
      for (const [cat, title, desc] of rules) {
        await c.query(`INSERT INTO temple_rules (temple_id, category, title, description, sort_order, source) VALUES ($1,$2,$3,$4,$5,$6)`, [id, cat, title, desc, i++, 'YatraSetu editorial (demo) — general visitor guidance']);
      }
      for (const f of FACILITIES) {
        const avail = t.facilities?.[f] ?? 'UNKNOWN';
        await c.query(`INSERT INTO temple_facilities (temple_id, facility, availability, source) VALUES ($1,$2,$3,$4)`, [id, f, avail, avail === 'UNKNOWN' ? null : 'Editorial (demo) — reported, not confirmed']);
      }
    }
    for (const a of templesData.attractions) {
      await c.query(`INSERT INTO places (city_id, name, category, description, latitude, longitude, is_demo, source) VALUES ($1,$2,'ATTRACTION',$3,$4,$5,false,'YatraSetu editorial (approximate location)')`, [cityIds[a.city], a.name, a.description, a.lat, a.lng]);
    }
    log(`[seed] ${templesData.temples.length} temples (+ timings, rules, facilities), ${templesData.attractions.length} attractions`);

    // ---------- festivals
    for (const f of festivalsData.festivals) {
      const tid = templeIds[f.temple];
      const t = templesData.temples.find((x: any) => x.slug === f.temple);
      const cityId = t ? cityIds[t.city] : null;
      const stateSlug = geo.cities.find((x: any) => x.slug === t?.city)?.state;
      await c.query(
        `INSERT INTO festivals (slug, name, temple_id, city_id, state_id, start_date, end_date, date_status, description, special_timings, is_demo, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,$11)`,
        [f.slug, f.name, tid, cityId, stateSlug ? stateIds[stateSlug] : null, f.start, f.end, f.status, f.description, 'Special timings will be announced by the temple authority.', 'YatraSetu editorial estimate from the Hindu lunar calendar'],
      );
    }
    log(`[seed] ${festivalsData.festivals.length} festivals`);

    // ---------- language & phrases
    let so = 0;
    for (const l of phrasesData.languages) {
      await c.query(`INSERT INTO languages (code, name, native_name, script, tts_locale, is_indian, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [l.code, l.name, l.native, l.script, l.tts, l.indian !== false, so++]);
    }
    so = 0;
    for (const p of phrasesData.phrases) {
      const pid = (await ins(c, `INSERT INTO phrases (category, audiences, english, sort_order) VALUES ($1,$2,$3,$4) RETURNING id`, [p.cat, p.aud, p.en, so++])).id;
      for (const [code, [text, phon]] of Object.entries(p.t as Record<string, [string, string]>)) {
        await c.query(`INSERT INTO phrase_translations (phrase_id, language_code, text, phonetic) VALUES ($1,$2,$3,$4)`, [pid, code, text, phon]);
      }
    }
    log(`[seed] ${phrasesData.languages.length} languages, ${phrasesData.phrases.length} phrases`);

    // ---------- guides, food, emergency, official sources
    so = 0;
    for (const g of guidesData.guides) {
      await c.query(`INSERT INTO guide_articles (slug, category, title, summary, points, sort_order, source) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [g.slug, g.category, g.title, g.summary, g.points, so++, 'YatraSetu editorial guidance']);
    }
    for (const f of guidesData.food) {
      await c.query(`INSERT INTO food_items (name, local_names, region, description, diet, common_ingredients, spice_level, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [f.name, f.local, f.region, f.description, f.diet, f.ingredients, f.spice, f.notes]);
    }
    so = 0;
    for (const e of guidesData.emergency_contacts) {
      await c.query(`INSERT INTO emergency_contacts (name, number, description, scope, source, source_url, verification_status, sort_order) VALUES ($1,$2,$3,'NATIONAL',$4,$5,$6,$7)`, [e.name, e.number, e.description, e.source, e.url, e.status, so++]);
    }
    const govVerified = new Set(['tourism.gov.in', 'incredibleindia.gov.in', '112.gov.in', '1800111363', '1363', '112']);
    for (const o of guidesData.official_sources) {
      await c.query(
        `INSERT INTO official_sources (temple_id, name, kind, value, verification_status, notes) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (kind, value) DO NOTHING`,
        [o.temple ? templeIds[o.temple] : null, o.name, o.kind, o.value, govVerified.has(o.value) ? 'VERIFIED_OFFICIAL' : 'PENDING_VERIFICATION', govVerified.has(o.value) ? 'Checked against Government of India pages on 2026-12-07' : 'Widely known official domain — awaiting administrator verification'],
      );
    }
    log('[seed] guides, food glossary, emergency contacts, official-source registry');

    // ---------- admin assignment
    const kashi = templeIds['kashi-vishwanath-temple-varanasi'];
    const meenakshi = templeIds['meenakshi-amman-temple-madurai'];
    await c.query(`INSERT INTO admin_assignments (user_id, temple_id, assigned_by) VALUES ($1,$2,$3),($1,$4,$3)`, [users['templeadmin@yatrasetu.dev'], kashi, users['superadmin@yatrasetu.dev'], meenakshi]);

    // ---------- demo user content
    const pilgrim = users['pilgrim@yatrasetu.dev'];
    const traveller = users['traveller@yatrasetu.dev'];
    for (const s of ['kashi-vishwanath-temple-varanasi', 'meenakshi-amman-temple-madurai', 'jagannath-temple-puri', 'sri-venkateswara-temple-tirumala']) {
      await c.query('INSERT INTO saved_temples (user_id, temple_id) VALUES ($1,$2)', [pilgrim, templeIds[s]]);
    }
    await c.query(`INSERT INTO visited_temples (user_id, temple_id, visited_on, notes) VALUES ($1,$2,$3,'Visited with parents — early morning darshan was calm.'),($1,$4,$5,NULL)`, [pilgrim, templeIds['brihadeeswarar-temple-thanjavur'], daysFromNow(-120), templeIds['siddhivinayak-temple-mumbai'], daysFromNow(-40)]);
    const fest = (await c.query(`SELECT id FROM festivals WHERE slug IN ('maha-shivaratri-kashi-2027','rath-yatra-puri-2027')`)).rows;
    for (const f of fest) await c.query('INSERT INTO festival_reminders (user_id, festival_id, remind_days_before) VALUES ($1,$2,7)', [pilgrim, f.id]);

    // Reviews (demo)
    const reviews: [string, string, number, string][] = [
      [pilgrim, 'kashi-vishwanath-temple-varanasi', 5, 'The new corridor from the ghats makes access much easier. Lockers for phones are near the gates. (Demo review)'],
      [traveller, 'kashi-vishwanath-temple-varanasi', 4, 'Very crowded in the evening but well organised. Go before sunrise. (Demo review)'],
      [pilgrim, 'meenakshi-amman-temple-madurai', 5, 'Breathtaking gopurams. Allow at least two hours. (Demo review)'],
      [traveller, 'sun-temple-konark', 5, 'Astonishing carvings — hire a licensed guide at the ticket office. (Demo review)'],
      [traveller, 'swaminarayan-akshardham-delhi', 4, 'Phones are not allowed, so plan where to meet your group. (Demo review)'],
    ];
    for (const [u, s, r, txt] of reviews) await c.query('INSERT INTO reviews (temple_id, user_id, rating, comment) VALUES ($1,$2,$3,$4)', [templeIds[s], u, r, txt]);

    // Lost & found (demo)
    const lost = await ins(c, `INSERT INTO lost_found_cases (case_code, case_type, user_id, item_name, category, description, temple_id, location_text, occurred_on, approx_time, contact_name, contact_phone, contact_email, status, is_demo)
       VALUES ($1,'LOST',$2,'Black backpack','BAG','Black backpack with a red keychain and a steel water bottle; contains spectacles.',$3,'Near the Gate 4 locker area',$4,'Around 7 am','Asha Menon','9800000001','pilgrim@yatrasetu.dev','POSSIBLE_MATCH',true) RETURNING id, case_code`,
      [generateCaseCode('LOST'), pilgrim, kashi, daysFromNow(-3)]);
    const found = await ins(c, `INSERT INTO lost_found_cases (case_code, case_type, user_id, item_name, category, description, temple_id, location_text, occurred_on, approx_time, contact_name, contact_phone, contact_email, status, is_demo, matched_case_id)
       VALUES ($1,'FOUND',$2,'Backpack','BAG','Found a black backpack with a red keychain on a bench near the lockers.',$3,'Bench near lockers, Gate 4',$4,'Morning','Emma Clarke','9800000002','traveller@yatrasetu.dev','POSSIBLE_MATCH',true,$5) RETURNING id, case_code`,
      [generateCaseCode('FOUND'), traveller, kashi, daysFromNow(-3), lost.id]);
    await c.query('UPDATE lost_found_cases SET matched_case_id = $1 WHERE id = $2', [found.id, lost.id]);
    await c.query(`INSERT INTO lost_found_cases (case_code, case_type, user_id, item_name, category, description, temple_id, location_text, occurred_on, contact_name, contact_email, status, is_demo)
       VALUES ($1,'LOST',$2,'Silver anklet','JEWELLERY','Single silver anklet with small bells.',$3,'Golden Lotus Tank steps',$4,'Asha Menon','pilgrim@yatrasetu.dev','OPEN',true)`, [generateCaseCode('LOST'), pilgrim, meenakshi, daysFromNow(-10)]);
    for (const [cid, msg, kind, internal] of [
      [lost.id, 'Case registered.', 'SYSTEM', false],
      [lost.id, `A possible match was found (${found.case_code}). Our team will verify ownership before sharing any contact details.`, 'MATCH', false],
      [found.id, 'Case registered. Thank you for reporting a found item.', 'SYSTEM', false],
      [found.id, `A possible owner was found (${lost.case_code}). Our team will contact you.`, 'MATCH', false],
      [lost.id, 'Spoke to locker staff at Gate 4 — bag described matches. Awaiting ID verification. (internal demo note)', 'MESSAGE', true],
    ] as const) {
      await c.query('INSERT INTO lost_found_updates (case_id, author_id, kind, message, is_internal) VALUES ($1,$2,$3,$4,$5)', [cid, kind === 'MESSAGE' ? users['templeadmin@yatrasetu.dev'] : null, kind, msg, internal]);
    }

    // Reports, change request, announcements, notifications
    const timing = (await c.query(`SELECT id FROM temple_timings WHERE temple_id = $1 ORDER BY sort_order LIMIT 1`, [meenakshi])).rows[0];
    await c.query(`UPDATE temple_timings SET verification_status = 'REPORTED_OUTDATED' WHERE id = $1`, [timing.id]);
    await c.query(`INSERT INTO reports (temple_id, user_id, entity_type, entity_id, reason, details) VALUES ($1,$2,'TIMING',$3,'OUTDATED','Morning closing time was different when I visited last week (demo report).')`, [meenakshi, traveller, timing.id]);
    await c.query(`INSERT INTO verification_events (temple_id, entity_type, entity_id, action, status_from, status_to, actor_id, note) VALUES ($1,'TIMING',$2,'REPORTED','PENDING_VERIFICATION','REPORTED_OUTDATED',$3,'User report (demo)')`, [meenakshi, timing.id, traveller]);
    await c.query(
      `INSERT INTO change_requests (temple_id, submitted_by, entity_type, payload, summary, source, source_url) VALUES ($1,$2,'TIMINGS',$3,$4,$5,$6)`,
      [kashi, users['templeadmin@yatrasetu.dev'], JSON.stringify({ items: [
        { kind: 'GENERAL', label: 'Temple open', days: 'Daily', start_time: '03:00', end_time: '23:00', notes: 'Closed briefly during aartis.' },
        { kind: 'POOJA', label: 'Mangala aarti', days: 'Daily', start_time: '03:00', end_time: '04:00', notes: 'Book only on the official website.' },
        { kind: 'POOJA', label: 'Shringar / Bhog aarti', days: 'Daily', start_time: '21:00', end_time: '22:15', notes: null },
      ] }), 'Updated daily timings incl. evening aarti (DEMO submission)', 'Temple trust notice board (demo)', 'https://shrikashivishwanath.org'],
    );
    await c.query(`INSERT INTO announcements (temple_id, title, body, priority, created_by) VALUES (NULL,$1,$2,'INFO',$3)`, [
      'Welcome to the YatraSetu demo', 'All temple timings in this demo are illustrative and pending verification. Always confirm with official sources before you travel.', users['superadmin@yatrasetu.dev'],
    ]);
    await c.query(`INSERT INTO announcements (temple_id, title, body, priority, created_by) VALUES ($1,$2,$3,'IMPORTANT',$4)`, [
      kashi, 'Phones not allowed inside (demo announcement)', 'Please deposit mobile phones and electronic items in the lockers before joining the queue.', users['templeadmin@yatrasetu.dev'],
    ]);
    await c.query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1,$2,$3,$4),($1,$5,$6,$7)`, [
      pilgrim, 'Possible match for your lost item', `We found a possible match for case ${lost.case_code}.`, `/lost-found/${lost.id}`,
      'Festival reminder set', 'You will be reminded 7 days before Maha Shivaratri at Kashi Vishwanath.', '/festivals',
    ]);

    // Activity history for analytics (demo)
    const actions = ['VIEW_TEMPLE', 'SEARCH', 'AI_QUESTION', 'PLAN_CREATED', 'PHRASE_VIEWED'];
    const slugs = Object.keys(templeIds);
    for (let d = 13; d >= 0; d--) {
      const count = 6 + ((d * 7) % 9);
      for (let k = 0; k < count; k++) {
        const a = actions[(d + k) % actions.length];
        const s = slugs[(d * 3 + k) % slugs.length];
        await c.query(`INSERT INTO activity_log (user_id, action, entity_type, entity_id, metadata, created_at) VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval - ($7 || ' minutes')::interval)`, [
          k % 2 ? pilgrim : traveller, a, a === 'VIEW_TEMPLE' ? 'temple' : null, a === 'VIEW_TEMPLE' ? String(templeIds[s]) : null, JSON.stringify({ demo: true, ...(a === 'SEARCH' ? { q: s.split('-')[0] } : {}) }), d, k * 37,
        ]);
      }
    }
    return { users, templeIds };
  });

  // Itinerary is generated with the real planner (needs committed data).
  const plan = await generatePlan({ destination: 'Varanasi', days: 2, travellers: 3, withElderly: true, includeAttractions: true });
  await tx(async (c) => {
    const it = await ins(c, `INSERT INTO itineraries (user_id, title, start_location, destination, start_date, days, travellers, budget, travel_group, preferences, notes)
      VALUES ($1,$2,'Chennai','Varanasi',$3,2,3,'MODERATE','FAMILY',$4,'Sample itinerary generated by the YatraSetu planner (demo).') RETURNING id`,
      [ids.users['pilgrim@yatrasetu.dev'], 'Kashi with Amma & Appa', daysFromNow(45), JSON.stringify({ withElderly: true, pace: 'RELAXED' })]);
    for (const item of plan.items) {
      await c.query(`INSERT INTO itinerary_items (itinerary_id, day_number, position, item_type, temple_id, place_name, start_time, duration_minutes, distance_km_estimate, transport_suggestion, notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [it.id, item.day_number, item.position, item.item_type, item.temple_id, item.place_name, item.start_time, item.duration_minutes, item.distance_km_estimate, item.transport_suggestion, item.notes]);
    }
  });
  log('[seed] demo itineraries, lost & found cases, reviews, reports, change request, announcements, analytics');
  log('[seed] done ✔');
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] ?? '').href;
if (isMain) {
  seed()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error('[seed] failed:', err.message);
      if (/relation .* does not exist/.test(err.message)) console.error('Run "npm run db:migrate" first.');
      await pool.end();
      process.exit(1);
    });
}
