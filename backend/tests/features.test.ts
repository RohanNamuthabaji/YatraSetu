import { afterAll, describe, expect, it } from 'vitest';
import { api, bearer, login, PNG_1PX } from './helpers.js';
import { pool } from '../src/db/pool.js';
import { transliterate, guessLanguageFromScript } from '../src/utils/transliterate.js';

afterAll(async () => {
  await pool.end();
});

describe('temple discovery', () => {
  it('lists states with temple counts', async () => {
    const res = await api().get('/api/geo/states');
    expect(res.status).toBe(200);
    expect(res.body.states.length).toBeGreaterThanOrEqual(10);
    expect(res.body.states.find((s: any) => s.slug === 'tamil-nadu').temple_count).toBeGreaterThanOrEqual(4);
  });

  it('filters by state, city, deity and accessibility, with pagination', async () => {
    const tn = await api().get('/api/temples?state=tamil-nadu&pageSize=2&page=1');
    expect(tn.body.temples).toHaveLength(2);
    expect(tn.body.total).toBeGreaterThanOrEqual(4);
    expect(tn.body.totalPages).toBe(Math.ceil(tn.body.total / 2));
    const shiva = await api().get('/api/temples?deity=shiva&pageSize=50');
    expect(shiva.body.temples.every((t: any) => t.deity_tags.includes('shiva') || /shiva/i.test(t.main_deity))).toBe(true);
    const wc = await api().get('/api/temples?wheelchair=true&pageSize=50');
    expect(wc.body.temples.every((t: any) => ['YES', 'PARTIAL'].includes(t.wheelchair_access))).toBe(true);
    const fac = await api().get('/api/temples?facilities=LOCKER&pageSize=50');
    expect(fac.body.total).toBeGreaterThan(0);
    const verified = await api().get('/api/temples?verifiedOnly=true');
    expect(verified.body.total).toBe(0); // nothing in the demo seed is verified until an admin verifies it
  });

  it('searches by text and sorts by distance from a location (PostGIS or Haversine)', async () => {
    const s = await api().get('/api/temples?q=meenakshi');
    expect(s.body.temples[0].slug).toBe('meenakshi-amman-temple-madurai');
    const near = await api().get('/api/temples?lat=9.92&lng=78.12&radiusKm=250&sort=distance');
    expect(near.body.temples[0].slug).toBe('meenakshi-amman-temple-madurai');
    const d = near.body.temples.map((t: any) => Number(t.distance_km));
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it('returns a full temple profile with verification metadata and directions', async () => {
    const res = await api().get('/api/temples/kashi-vishwanath-temple-varanasi');
    expect(res.status).toBe(200);
    const t = res.body.temple;
    expect(t.verification_status).toBe('PENDING_VERIFICATION');
    expect(t.timings.length).toBeGreaterThan(0);
    expect(t.rules.some((r: any) => r.category === 'MOBILE')).toBe(true);
    expect(t.facilities).toHaveLength(10);
    expect(res.body.directions.googleMaps).toContain('25.3109');
    expect(res.body.directions.note).toMatch(/does not book/);
    expect((await api().get('/api/temples/not-a-temple')).status).toBe(404);
  });

  it('saves, marks visited, reviews and reports outdated info', async () => {
    const t = await login('traveller');
    const temple = (await api().get('/api/temples/somnath-temple')).body.temple;
    expect((await api().put(`/api/temples/${temple.id}/save`).set(bearer(t))).body.saved).toBe(true);
    expect((await api().put(`/api/temples/${temple.id}/visited`).set(bearer(t)).send({ notes: 'Lovely evening aarti' })).body.visited).toBe(true);
    const rv = await api().post(`/api/temples/${temple.id}/reviews`).set(bearer(t)).send({ rating: 5, comment: 'Peaceful' });
    expect(rv.status).toBe(201);
    const timing = temple.timings[0];
    const rep = await api().post(`/api/temples/${temple.id}/reports`).set(bearer(t)).send({ entityType: 'TIMING', entityId: timing.id, reason: 'OUTDATED', details: 'Closing time changed last month' });
    expect(rep.status).toBe(201);
    const after = (await api().get('/api/temples/somnath-temple')).body.temple;
    expect(after.timings.find((x: any) => x.id === timing.id).verification_status).toBe('REPORTED_OUTDATED');
    const personal = (await api().get('/api/temples/somnath-temple').set(bearer(t))).body.personal;
    expect(personal.saved).toBe(true);
    expect(personal.my_review.rating).toBe(5);
  });
});

describe('verification workflow (temple admin → super admin)', () => {
  it('temple admin submits a correction; super admin approves; data becomes verified', async () => {
    const ta = await login('templeAdmin');
    const sa = await login('superAdmin');
    const kashi = (await pool.query(`SELECT id FROM temples WHERE slug = 'kashi-vishwanath-temple-varanasi'`)).rows[0].id;
    const bad = await api().post(`/api/admin/temples/${kashi}/change-requests`).set(bearer(ta)).send({ entityType: 'TIMINGS', summary: 'bad', payload: { items: [{ kind: 'GENERAL', label: 'x', start_time: '25:00' }] } });
    expect(bad.status).toBe(400);
    const cr = await api().post(`/api/admin/temples/${kashi}/change-requests`).set(bearer(ta)).send({
      entityType: 'RULES', summary: 'Updated mobile rule', source: 'Temple notice', sourceUrl: 'https://shrikashivishwanath.org',
      payload: { items: [{ category: 'MOBILE', title: 'No phones', description: 'Deposit phones in lockers.' }, { category: 'FOOTWEAR', title: 'Footwear', description: 'Remove footwear at Gate 4.' }] },
    });
    expect(cr.status).toBe(201);
    // temple admin cannot approve their own change
    expect((await api().post(`/api/super-admin/change-requests/${cr.body.changeRequest.id}/approve`).set(bearer(ta)).send({})).status).toBe(403);
    const ok = await api().post(`/api/super-admin/change-requests/${cr.body.changeRequest.id}/approve`).set(bearer(sa)).send({ markAs: 'VERIFIED_OFFICIAL' });
    expect(ok.status).toBe(200);
    const t = (await api().get('/api/temples/kashi-vishwanath-temple-varanasi')).body.temple;
    expect(t.rules).toHaveLength(2);
    expect(t.rules.every((r: any) => r.verification_status === 'VERIFIED_OFFICIAL' && r.verified_by_name)).toBe(true);
    expect((await api().post(`/api/super-admin/change-requests/${cr.body.changeRequest.id}/approve`).set(bearer(sa)).send({})).status).toBe(400);
  });

  it('super admin dismisses a report and the previous status is restored', async () => {
    const sa = await login('superAdmin');
    const reports = (await api().get('/api/admin/reports').set(bearer(sa))).body.reports;
    const r = reports.find((x: any) => x.entity_type === 'TIMING' && x.status === 'OPEN');
    const res = await api().post(`/api/super-admin/reports/${r.id}/resolve`).set(bearer(sa)).send({ action: 'DISMISS', response: 'Checked — timing is unchanged.' });
    expect(res.status).toBe(200);
    const st = (await pool.query('SELECT verification_status FROM temple_timings WHERE id = $1', [r.entity_id])).rows[0].verification_status;
    expect(st).toBe('PENDING_VERIFICATION');
  });

  it('super admin can set a temple verified with cascade', async () => {
    const sa = await login('superAdmin');
    const id = (await pool.query(`SELECT id FROM temples WHERE slug = 'sun-temple-konark'`)).rows[0].id;
    const res = await api().patch(`/api/super-admin/verification/TEMPLE/${id}`).set(bearer(sa)).send({ status: 'VERIFIED_OFFICIAL', source: 'ASI website', sourceUrl: 'https://asi.nic.in', cascade: true });
    expect(res.status).toBe(200);
    const list = await api().get('/api/temples?verifiedOnly=true');
    expect(list.body.temples.map((t: any) => t.slug)).toContain('sun-temple-konark');
  });
});

describe('itineraries', () => {
  let id = '';
  it('generates a plan with estimates only (no save)', async () => {
    const res = await api().post('/api/itineraries/generate').send({ destination: 'Tamil Nadu', days: 3, travellers: 2, withElderly: true });
    expect(res.status).toBe(200);
    const p = res.body.plan;
    expect(p.items.filter((i: any) => i.item_type === 'TEMPLE').length).toBeGreaterThanOrEqual(3);
    expect(p.estimateNotice).toMatch(/estimate/i);
    expect(new Set(p.items.map((i: any) => i.day_number)).size).toBe(3);
    expect((await api().post('/api/itineraries/generate').send({ destination: 'Atlantis', days: 2 })).status).toBe(400);
  });

  it('creates, edits/reorders, shares and deletes a saved itinerary', async () => {
    const t = await login('user');
    const created = await api().post('/api/itineraries').set(bearer(t)).send({ title: 'Madurai weekend', destination: 'Madurai', days: 2, travellers: 2 });
    expect(created.status).toBe(201);
    id = created.body.itinerary.id;
    const items = created.body.items;
    const reversed = [...items].reverse().map((i: any, idx: number) => ({ ...i, position: idx, day_number: 1 }));
    reversed.push({ day_number: 2, item_type: 'CUSTOM', place_name: 'Shopping at Puthu Mandapam', notes: 'Custom stop' });
    const upd = await api().put(`/api/itineraries/${id}`).set(bearer(t)).send({ title: 'Madurai weekend (edited)', items: reversed });
    expect(upd.status).toBe(200);
    expect(upd.body.itinerary.title).toBe('Madurai weekend (edited)');
    expect(upd.body.items[0].place_name).toBe(items[items.length - 1].place_name);
    expect(upd.body.items.at(-1).place_name).toBe('Shopping at Puthu Mandapam');
    const other = await login('traveller');
    expect((await api().get(`/api/itineraries/${id}`).set(bearer(other))).status).toBe(403);
    const share = await api().post(`/api/itineraries/${id}/share`).set(bearer(t)).send({ enabled: true });
    const pub = await api().get(`/api/itineraries/shared/${share.body.shareToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.itinerary.title).toBe('Madurai weekend (edited)');
    await api().post(`/api/itineraries/${id}/share`).set(bearer(t)).send({ enabled: false });
    expect((await api().get(`/api/itineraries/shared/${share.body.shareToken}`)).status).toBe(404);
    expect((await api().delete(`/api/itineraries/${id}`).set(bearer(t))).status).toBe(200);
    expect((await api().get(`/api/itineraries/${id}`).set(bearer(t))).status).toBe(404);
  });
});

describe('lost & found', () => {
  it('creates LOST + FOUND cases, auto-matches, protects contacts and completes the return', async () => {
    const owner = await login('user');
    const finder = await login('traveller');
    const ta = await login('templeAdmin');
    const meenakshi = (await pool.query(`SELECT id FROM temples WHERE slug = 'meenakshi-amman-temple-madurai'`)).rows[0].id;
    const today = new Date().toISOString().slice(0, 10);

    const lost = await api().post('/api/lost-found').set(bearer(owner))
      .field('caseType', 'LOST').field('itemName', 'Blue wallet').field('category', 'WALLET')
      .field('description', 'Blue leather wallet with Aadhaar card').field('templeId', String(meenakshi))
      .field('occurredOn', today).field('contactName', 'Asha').field('contactPhone', '9800011111')
      .attach('photo', PNG_1PX, { filename: 'wallet.png', contentType: 'image/png' });
    expect(lost.status).toBe(201);
    expect(lost.body.case.case_code).toMatch(/^YS-L-\d{4}-[A-Z0-9]{6}$/);
    expect(lost.body.case.photo_url).toMatch(/^\/uploads\/lost-found\//);

    const found = await api().post('/api/lost-found').set(bearer(finder)).field('caseType', 'FOUND').field('itemName', 'Wallet')
      .field('category', 'WALLET').field('description', 'Found blue leather wallet near the east gopuram').field('templeId', String(meenakshi))
      .field('occurredOn', today).field('contactName', 'Emma').field('contactEmail', 'emma@example.com');
    expect(found.status).toBe(201);
    expect(found.body.matches.map((m: any) => m.id)).toContain(lost.body.case.id);
    expect(found.body.matches[0]).not.toHaveProperty('contact_phone');
    expect(found.body.case.status).toBe('POSSIBLE_MATCH');

    // finder cannot open the owner's case
    expect((await api().get(`/api/lost-found/${lost.body.case.id}`).set(bearer(finder))).status).toBe(403);
    // assigned temple admin can, and sees contact details of the matches to mediate
    const adminView = await api().get(`/api/lost-found/${lost.body.case.id}`).set(bearer(ta));
    expect(adminView.status).toBe(200);
    expect(adminView.body.matches[0].contact.contact_email).toBe('emma@example.com');
    const st = await api().patch(`/api/lost-found/${lost.body.case.id}/status`).set(bearer(ta)).send({ status: 'UNDER_INVESTIGATION', message: 'Verifying ID', matchedCaseId: found.body.case.id });
    expect(st.status).toBe(200);
    await api().post(`/api/lost-found/${lost.body.case.id}/messages`).set(bearer(ta)).send({ message: 'internal note', internal: true });
    const ownerView = await api().get(`/api/lost-found/${lost.body.case.id}`).set(bearer(owner));
    expect(ownerView.body.updates.some((u: any) => u.message === 'internal note')).toBe(false);
    // users cannot set statuses
    expect((await api().patch(`/api/lost-found/${lost.body.case.id}/status`).set(bearer(owner)).send({ status: 'CLOSED' })).status).toBe(403);
    const ret = await api().post(`/api/lost-found/${lost.body.case.id}/confirm-return`).set(bearer(owner));
    expect(ret.body.case.status).toBe('RETURNED');
    const linked = (await pool.query('SELECT status FROM lost_found_cases WHERE id = $1', [found.body.case.id])).rows[0];
    expect(linked.status).toBe('RETURNED');
  });

  it('rejects non-image uploads and missing contact info', async () => {
    const t = await login('user');
    const fake = await api().post('/api/lost-found').set(bearer(t)).field('caseType', 'LOST').field('itemName', 'Bag').field('category', 'BAG')
      .field('description', 'A bag').field('occurredOn', '2026-01-01').field('contactName', 'A').field('contactPhone', '123')
      .attach('photo', Buffer.from('<?php echo 1; ?>'), { filename: 'x.png', contentType: 'image/png' });
    expect(fake.status).toBe(400);
    const noContact = await api().post('/api/lost-found').set(bearer(t)).field('caseType', 'LOST').field('itemName', 'Bag').field('category', 'BAG')
      .field('description', 'A bag').field('occurredOn', '2026-01-01').field('contactName', 'Asha');
    expect(noContact.status).toBe(400);
  });
});

describe('Yatra AI (demo mode, grounded in DB)', () => {
  it('answers temple questions from data and persists the conversation', async () => {
    const t = await login('user');
    const r1 = await api().post('/api/ai/chat').set(bearer(t)).send({ message: 'What are the timings of Meenakshi temple?' });
    expect(r1.status).toBe(200);
    expect(r1.body.reply.isDemo).toBe(true);
    expect(r1.body.reply.content).toMatch(/Meenakshi/);
    expect(r1.body.reply.content).toMatch(/pending verification|verified|reported/);
    const r2 = await api().post('/api/ai/chat').set(bearer(t)).send({ message: 'What should I wear?', conversationId: r1.body.conversationId, templeId: r1.body.reply.contextTemples[0].id });
    expect(r2.body.reply.content).toMatch(/wear/i);
    const conv = await api().get(`/api/ai/conversations/${r1.body.conversationId}`).set(bearer(t));
    expect(conv.body.messages).toHaveLength(4);
  });
  it('plans a trip from a natural-language request', async () => {
    const r = await api().post('/api/ai/chat').send({ message: 'Plan a 2 day pilgrimage to Uttarakhand' });
    expect(r.body.reply.content).toMatch(/Day 1/);
    expect(r.body.reply.actions[0].href).toMatch(/^\/plan/);
  });
});

describe('language tools', () => {
  it('translates phrasebook sentences with pronunciation; is honest in demo mode for free text', async () => {
    const ok = await api().post('/api/language/translate').send({ text: 'Where is the restroom?', target: 'hi' });
    expect(ok.body.translatedText).toBe('शौचालय कहाँ है?');
    expect(ok.body.pronunciation).toBe('Shauchalay kahan hai?');
    const back = await api().post('/api/language/translate').send({ text: 'நன்றி.', target: 'en' });
    expect(back.body.translatedText).toBe('Thank you.');
    const free = await api().post('/api/language/translate').send({ text: 'The sunset over the river is beautiful', target: 'ta' });
    expect(free.body.isDemo).toBe(true);
    expect(free.body.translatedText).toBeNull();
  });
  it('returns phrases filtered by audience', async () => {
    const r = await api().get('/api/language/phrases?lang=kn&audience=AUTO_DRIVER');
    expect(r.body.phrases.length).toBeGreaterThan(5);
    expect(r.body.phrases.every((p: any) => p.audiences.includes('AUTO_DRIVER') && p.text)).toBe(true);
  });
  it('scan returns clearly-labelled sample output in demo mode', async () => {
    const r = await api().post('/api/language/scan').attach('image', PNG_1PX, { filename: 's.png', contentType: 'image/png' });
    expect(r.status).toBe(200);
    expect(r.body.ocr.isDemo).toBe(true);
    expect(r.body.ocr.notice).toMatch(/NOT read/);
    expect(r.body.explanation).toMatch(/footwear|mobile/);
  });
  it('transliterates Indic scripts approximately', () => {
    expect(transliterate('नमस्ते')).toBe('Namaste');
    expect(transliterate('வணக்கம்')).toBe('Vanakkam');
    expect(guessLanguageFromScript('ಧನ್ಯವಾದಗಳು')).toBe('kn');
  });
});

describe('festivals, safety and dashboard', () => {
  it('saves a festival reminder and exports .ics', async () => {
    const t = await login('traveller');
    const list = await api().get('/api/festivals').set(bearer(t));
    expect(list.body.festivals.length).toBeGreaterThan(5);
    const f = list.body.festivals[0];
    expect(['APPROXIMATE', 'AWAITING_OFFICIAL', 'CONFIRMED']).toContain(f.date_status);
    expect((await api().put(`/api/festivals/${f.id}/reminder`).set(bearer(t)).send({ remindDaysBefore: 3 })).status).toBe(200);
    const again = await api().get('/api/festivals').set(bearer(t));
    expect(again.body.festivals.find((x: any) => x.id === f.id).saved).toBe(true);
    const ics = await api().get(`/api/festivals/${f.id}/ics`);
    expect(ics.headers['content-type']).toMatch(/text\/calendar/);
    expect(ics.text).toContain('BEGIN:VEVENT');
  });

  it('Is This Official? recognises registry domains and look-alikes', async () => {
    const real = await api().post('/api/safety/is-official').send({ value: 'https://www.tirumala.org/donations' });
    expect(['LISTED_VERIFIED', 'LISTED_PENDING']).toContain(real.body.verdict);
    const gov = await api().post('/api/safety/is-official').send({ value: '1800-11-1363' });
    expect(gov.body.verdict).toBe('LISTED_VERIFIED');
    const fake = await api().post('/api/safety/is-official').send({ value: 'tirumaala.org' });
    expect(fake.body.verdict).toBe('LOOKALIKE');
    const upi = await api().post('/api/safety/is-official').send({ value: 'temple.donation@okbank' });
    expect(upi.body.verdict).toBe('CANNOT_CHECK');
  });

  it('emergency contacts come from cited sources', async () => {
    const r = await api().get('/api/safety/emergency-contacts');
    const ers = r.body.contacts.find((c: any) => c.number === '112');
    expect(ers.verification_status).toBe('VERIFIED_OFFICIAL');
    expect(ers.source_url).toMatch(/112\.gov\.in/);
  });

  it('dashboard aggregates persisted personal data', async () => {
    const t = await login('user');
    const r = await api().get('/api/me/dashboard').set(bearer(t));
    expect(r.status).toBe(200);
    expect(r.body.savedTemples.length).toBeGreaterThanOrEqual(4);
    expect(r.body.festivalReminders.length).toBeGreaterThanOrEqual(2);
    expect(r.body.lostFoundCases.length).toBeGreaterThanOrEqual(2);
    expect(r.body.conversations.length).toBeGreaterThanOrEqual(1);
    const n = await api().get('/api/me/notifications').set(bearer(t));
    expect(n.body.notifications.length).toBeGreaterThan(0);
  });
});
