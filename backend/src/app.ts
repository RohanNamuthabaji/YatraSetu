import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config, PROJECT_ROOT } from './config.js';
import { hasPostgis, one, query } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/common.js';
import { authRouter } from './routes/auth.js';
import { geoRouter, templesRouter } from './routes/temples.js';
import { festivalsRouter } from './routes/festivals.js';
import { itinerariesRouter } from './routes/itineraries.js';
import { lostFoundRouter } from './routes/lostFound.js';
import { aiRouter } from './routes/assistant.js';
import { languageRouter } from './routes/language.js';
import { guidesRouter, mapsRouter, safetyRouter } from './routes/info.js';
import { meRouter } from './routes/me.js';
import { adminRouter } from './routes/admin.js';
import { superAdminRouter } from './routes/superAdmin.js';
import { providerStatus } from './providers/integrations.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: config.corsOrigins, credentials: false }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  if (!config.isTest) app.use(morgan(config.isProd ? 'combined' : 'dev'));

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: config.rateLimitPerMinute,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => config.isTest,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests — please slow down.' } },
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: config.authRateLimitPer15Min,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => config.isTest,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again in a few minutes.' } },
  });

  // Uploaded files (local storage provider). Served with nosniff via helmet.
  fs.mkdirSync(config.uploadDir, { recursive: true });
  app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d', index: false }));

  app.get('/api/health', async (_req, res) => {
    let db = 'down';
    try {
      await one('SELECT 1');
      db = 'up';
    } catch {
      db = 'down';
    }
    res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', db, postgis: db === 'up' ? await hasPostgis() : null, time: new Date().toISOString() });
  });

  app.get('/api/system/providers', (_req, res) => res.json(providerStatus()));

  app.get('/api/announcements', async (req, res) => {
    const templeId = req.query.templeId ? Number(req.query.templeId) : null;
    const rows = await query(
      `SELECT a.id, a.title, a.body, a.priority, a.starts_at, a.temple_id, t.name AS temple_name, t.slug AS temple_slug
         FROM announcements a LEFT JOIN temples t ON t.id = a.temple_id
        WHERE a.is_published AND a.starts_at <= now() AND (a.ends_at IS NULL OR a.ends_at > now())
          AND (($1::int IS NULL AND a.temple_id IS NULL) OR a.temple_id = $1)
        ORDER BY CASE a.priority WHEN 'URGENT' THEN 0 WHEN 'IMPORTANT' THEN 1 ELSE 2 END, a.starts_at DESC LIMIT 10`,
      [Number.isFinite(templeId) ? templeId : null],
    );
    res.json({ announcements: rows });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api/geo', geoRouter);
  app.use('/api/temples', templesRouter);
  app.use('/api/festivals', festivalsRouter);
  app.use('/api/itineraries', itinerariesRouter);
  app.use('/api/lost-found', lostFoundRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/language', languageRouter);
  app.use('/api/maps', mapsRouter);
  app.use('/api/safety', safetyRouter);
  app.use('/api/guides', guidesRouter);
  app.use('/api/me', meRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/super-admin', superAdminRouter);
  app.use('/api', notFoundHandler);

  // In production, serve the built frontend from the same origin (optional).
  const dist = path.join(PROJECT_ROOT, 'frontend', 'dist');
  if (config.isProd && fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
