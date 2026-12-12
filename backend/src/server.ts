import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { dispatchDueFestivalReminders } from './routes/festivals.js';
import { providerStatus } from './providers/integrations.js';

const app = createApp();

const server = app.listen(config.port, '0.0.0.0', async () => {
  console.log(`\n  🛕 YatraSetu API running on http://localhost:${config.port}`);
  console.log(`     Providers: ${JSON.stringify(Object.fromEntries(Object.entries(providerStatus()).map(([k, v]) => [k, (v as any).provider])))}`);
  try {
    await pool.query('SELECT 1');
    console.log('     Database: connected');
  } catch (err) {
    console.error(`     Database: NOT reachable (${(err as Error).message}). Check DATABASE_URL — see docs/TROUBLESHOOTING.md`);
  }
});

// Festival reminders: check every hour (and shortly after start).
const runReminders = () => dispatchDueFestivalReminders().then((n) => n && console.log(`[reminders] sent ${n}`)).catch((e) => console.warn('[reminders]', e.message));
setTimeout(runReminders, 10_000);
const timer = setInterval(runReminders, 60 * 60 * 1000);

function shutdown() {
  clearInterval(timer);
  server.close(() => pool.end().then(() => process.exit(0)));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
