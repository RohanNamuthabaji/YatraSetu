/** Drops and recreates the public schema, then migrates and seeds. Development only. */
import { config } from '../config.js';
import { pool, resetPostgisCache } from './pool.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

async function main() {
  if (config.isProd) throw new Error('db:reset is disabled in production.');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  console.log('[reset] schema dropped');
  resetPostgisCache();
  await migrate();
  await seed();
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error('[reset] failed:', err.message);
    await pool.end();
    process.exit(1);
  });
