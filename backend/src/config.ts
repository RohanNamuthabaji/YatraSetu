import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(here, '..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');

// Load the root .env first (single config file for the monorepo), then an optional backend/.env override.
for (const p of [path.join(PROJECT_ROOT, '.env'), path.join(BACKEND_ROOT, '.env')]) {
  if (fs.existsSync(p)) dotenv.config({ path: p, override: p.startsWith(BACKEND_ROOT), quiet: true } as dotenv.DotenvConfigOptions);
}

const env = (key: string, fallback = ''): string => (process.env[key] ?? fallback).trim();
const num = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== '' ? v : fallback;
};

const nodeEnv = env('NODE_ENV', 'development');
const jwtSecret = env('JWT_SECRET');
if (!jwtSecret || jwtSecret.length < 32) {
  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
  }
}

export const config = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: num('PORT', 4000),
  databaseUrl: env('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/yatrasetu'),
  databaseSsl: env('DATABASE_SSL') === 'true',
  jwtSecret: jwtSecret || 'dev-only-insecure-secret-change-me-in-env-file-0000',
  jwtExpiresIn: env('JWT_EXPIRES_IN', '7d'),
  corsOrigins: env('CORS_ORIGINS', 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  publicAppUrl: env('PUBLIC_APP_URL', 'http://localhost:5173'),
  publicApiUrl: env('PUBLIC_API_URL', 'http://localhost:4000'),
  rateLimitPerMinute: num('RATE_LIMIT_PER_MINUTE', 300),
  authRateLimitPer15Min: num('AUTH_RATE_LIMIT_PER_15MIN', 30),
  uploadDir: path.resolve(BACKEND_ROOT, env('UPLOAD_DIR', 'uploads')),
  maxUploadMb: num('MAX_UPLOAD_MB', 5),
  migrationsDir: path.join(PROJECT_ROOT, 'database', 'migrations'),
  seedsDir: path.join(PROJECT_ROOT, 'database', 'seeds'),

  ai: {
    provider: env('AI_PROVIDER', 'demo').toLowerCase(), // demo | anthropic | openai
    anthropicKey: env('ANTHROPIC_API_KEY'),
    anthropicModel: env('ANTHROPIC_MODEL', 'claude-sonnet-5-5'),
    openaiKey: env('OPENAI_API_KEY'),
    openaiModel: env('OPENAI_MODEL', 'gpt-4o-mini'),
    openaiBaseUrl: env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
  },
  translation: {
    provider: env('TRANSLATION_PROVIDER', 'demo').toLowerCase(), // demo | google | libretranslate
    googleKey: env('GOOGLE_TRANSLATE_API_KEY'),
    libreUrl: env('LIBRETRANSLATE_URL'),
    libreKey: env('LIBRETRANSLATE_API_KEY'),
  },
  ocr: {
    provider: env('OCR_PROVIDER', 'demo').toLowerCase(), // demo | tesseract | google
    googleVisionKey: env('GOOGLE_VISION_API_KEY'),
  },
  tts: {
    provider: env('TTS_PROVIDER', 'browser').toLowerCase(), // browser | google
    googleKey: env('GOOGLE_TTS_API_KEY'),
  },
  maps: {
    provider: env('MAPS_PROVIDER', 'osm').toLowerCase(), // osm | google | mapbox
    googleKey: env('GOOGLE_MAPS_API_KEY'),
    mapboxToken: env('MAPBOX_TOKEN'),
    overpassUrl: env('OVERPASS_URL', 'https://overpass-api.de/api/interpreter'),
    nearbyLive: env('NEARBY_LIVE_LOOKUP', 'true') !== 'false',
  },
  storage: {
    provider: env('STORAGE_PROVIDER', 'local').toLowerCase(), // local | cloudinary
    cloudinaryCloud: env('CLOUDINARY_CLOUD_NAME'),
    cloudinaryKey: env('CLOUDINARY_API_KEY'),
    cloudinarySecret: env('CLOUDINARY_API_SECRET'),
  },
  email: {
    provider: env('EMAIL_PROVIDER', 'console').toLowerCase(), // console | smtp
    smtpHost: env('SMTP_HOST'),
    smtpPort: num('SMTP_PORT', 587),
    smtpUser: env('SMTP_USER'),
    smtpPass: env('SMTP_PASS'),
    from: env('EMAIL_FROM', 'YatraSetu <no-reply@yatrasetu.local>'),
  },
};

export type AppConfig = typeof config;
