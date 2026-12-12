import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const p of [path.join(root, '.env'), path.join(root, 'backend', '.env')]) if (fs.existsSync(p)) dotenv.config({ path: p, quiet: true } as dotenv.DotenvConfigOptions);

/** TEST_DATABASE_URL, or DATABASE_URL with the database name suffixed by _test. Never the main database. */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/yatrasetu';
  const u = new URL(base);
  const name = u.pathname.replace(/^\//, '') || 'yatrasetu';
  u.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return u.toString();
}
