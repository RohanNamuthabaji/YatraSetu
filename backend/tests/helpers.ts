import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();
export const api = () => request(app);

export const CREDS = {
  user: { email: 'pilgrim@yatrasetu.dev', password: 'Pilgrim@123' },
  traveller: { email: 'traveller@yatrasetu.dev', password: 'Traveller@123' },
  templeAdmin: { email: 'templeadmin@yatrasetu.dev', password: 'TempleAdmin@123' },
  superAdmin: { email: 'superadmin@yatrasetu.dev', password: 'SuperAdmin@123' },
};

const cache = new Map<string, string>();
export async function login(who: keyof typeof CREDS): Promise<string> {
  if (cache.has(who)) return cache.get(who)!;
  const res = await api().post('/api/auth/login').send(CREDS[who]);
  if (res.status !== 200) throw new Error(`login failed for ${who}: ${res.status} ${JSON.stringify(res.body)}`);
  cache.set(who, res.body.token);
  return res.body.token;
}
export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

/** A tiny valid PNG (1x1). */
export const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
