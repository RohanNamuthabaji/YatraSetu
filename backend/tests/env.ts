// Runs before every test file: point the app at the dedicated test database.
import { testDatabaseUrl } from './testDb.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl();
process.env.AI_PROVIDER = 'demo';
process.env.TRANSLATION_PROVIDER = 'demo';
process.env.OCR_PROVIDER = 'demo';
process.env.NEARBY_LIVE_LOOKUP = 'false';
process.env.EMAIL_PROVIDER = 'console';
process.env.STORAGE_PROVIDER = 'local';
process.env.UPLOAD_DIR = 'uploads-test';
