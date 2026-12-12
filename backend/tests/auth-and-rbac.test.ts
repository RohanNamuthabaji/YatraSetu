import { afterAll, describe, expect, it } from 'vitest';
import { api, bearer, login } from './helpers.js';
import { pool } from '../src/db/pool.js';

afterAll(async () => {
  await pool.end();
});

describe('health', () => {
  it('reports database status', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.db).toBe('up');
  });
  it('returns JSON 404 for unknown API routes', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('authentication', () => {
  const email = `test-${Date.now()}@example.com`;
  let token = '';

  it('rejects weak passwords and invalid email', async () => {
    const res = await api().post('/api/auth/register').send({ fullName: 'T', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('registers a new user with role USER and hashed password', async () => {
    const res = await api().post('/api/auth/register').send({ fullName: 'Test Pilgrim', email, password: 'Secure123', travelTypes: ['FAMILY'] });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('USER');
    expect(res.body.user.travel_types).toEqual(['FAMILY']);
    token = res.body.token;
    const row = (await pool.query('SELECT password_hash FROM users WHERE email = $1', [email])).rows[0];
    expect(row.password_hash).not.toContain('Secure123');
    expect(row.password_hash.startsWith('$2')).toBe(true);
  });

  it('prevents duplicate registration', async () => {
    const res = await api().post('/api/auth/register').send({ fullName: 'Again', email: email.toUpperCase(), password: 'Secure123' });
    expect(res.status).toBe(409);
  });

  it('logs in and returns the profile; wrong password is 401', async () => {
    expect((await api().post('/api/auth/login').send({ email, password: 'Wrong1234' })).status).toBe(401);
    const res = await api().post('/api/auth/login').send({ email, password: 'Secure123' });
    expect(res.status).toBe(200);
    token = res.body.token;
    const me = await api().get('/api/auth/me').set(bearer(token));
    expect(me.body.user.email).toBe(email);
  });

  it('updates profile preferences', async () => {
    const res = await api().patch('/api/auth/me').set(bearer(token)).send({ travelTypes: ['ELDERLY', 'WHEELCHAIR'], phraseLanguage: 'ta', notifyEmail: true });
    expect(res.status).toBe(200);
    expect(res.body.user.travel_types).toEqual(['ELDERLY', 'WHEELCHAIR']);
    expect(res.body.user.phrase_language).toBe('ta');
  });

  it('logout invalidates the token server-side', async () => {
    expect((await api().post('/api/auth/logout').set(bearer(token))).status).toBe(200);
    const me = await api().get('/api/auth/me').set(bearer(token));
    expect(me.status).toBe(401);
  });

  it('rejects tampered tokens', async () => {
    const res = await api().get('/api/auth/me').set(bearer('abc.def.ghi'));
    expect(res.status).toBe(401);
  });
});

describe('role-based access control (enforced by the backend)', () => {
  it('anonymous users cannot reach protected routes', async () => {
    expect((await api().get('/api/me/dashboard')).status).toBe(401);
    expect((await api().get('/api/admin/temples')).status).toBe(401);
    expect((await api().get('/api/super-admin/stats')).status).toBe(401);
  });

  it('regular users are forbidden from admin portals', async () => {
    const t = await login('user');
    expect((await api().get('/api/admin/temples').set(bearer(t))).status).toBe(403);
    expect((await api().get('/api/super-admin/stats').set(bearer(t))).status).toBe(403);
  });

  it('temple admins see only assigned temples and cannot touch others', async () => {
    const t = await login('templeAdmin');
    const list = await api().get('/api/admin/temples').set(bearer(t));
    expect(list.status).toBe(200);
    const names = list.body.temples.map((x: any) => x.name).sort();
    expect(names).toEqual(['Meenakshi Amman Temple', 'Shri Kashi Vishwanath Temple']);
    const other = (await pool.query(`SELECT id FROM temples WHERE slug = 'somnath-temple'`)).rows[0].id;
    expect((await api().get(`/api/admin/temples/${other}`).set(bearer(t))).status).toBe(403);
    const cr = await api().post(`/api/admin/temples/${other}/change-requests`).set(bearer(t)).send({ entityType: 'RULES', summary: 'x', payload: { items: [{ category: 'OTHER', title: 'a', description: 'b' }] } });
    expect(cr.status).toBe(403);
    expect((await api().get('/api/super-admin/stats').set(bearer(t))).status).toBe(403);
    const ann = await api().post('/api/admin/announcements').set(bearer(t)).send({ title: 'Global?', body: 'Should be refused' });
    expect(ann.status).toBe(403);
  });

  it('super admins can access analytics', async () => {
    const t = await login('superAdmin');
    const res = await api().get('/api/super-admin/stats').set(bearer(t));
    expect(res.status).toBe(200);
    expect(res.body.totals.temples).toBeGreaterThanOrEqual(25);
    expect(res.body.daily).toHaveLength(14);
  });
});
