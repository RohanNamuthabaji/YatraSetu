import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { z, ZodError, type ZodType } from 'zod';
import { config } from '../config.js';
import { HttpError, badRequest } from '../utils/errors.js';

/** Validates and parses req.body / req.query / req.params. Parsed values are stored on req.valid. */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      valid: { body?: any; query?: any; params?: any };
    }
  }
}

export function validate(schemas: { body?: ZodType; query?: ZodType; params?: ZodType }) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.valid = req.valid ?? {};
    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse((req as any)[key] ?? {});
      if (!result.success) {
        throw badRequest('Validation failed', result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
      }
      req.valid[key] = result.data;
    }
    next();
  };
}

export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const uuidParam = z.object({ id: z.string().uuid() });
export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
};

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Validation failed', details: err.issues } });
    return;
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? `File is too large (max ${config.maxUploadMb} MB)` : err.message;
    res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
    return;
  }
  const anyErr = err as { type?: string; code?: string; message?: string };
  if (anyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body' } });
    return;
  }
  if (anyErr?.code === '23505') {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with these details already exists' } });
    return;
  }
  if (anyErr?.code === '23503') {
    res.status(400).json({ error: { code: 'BAD_REFERENCE', message: 'A referenced record does not exist' } });
    return;
  }
  if (anyErr?.code === 'ECONNREFUSED' || anyErr?.code === '3D000' || anyErr?.code === '28P01') {
    console.error('[db]', anyErr.message);
    res.status(503).json({ error: { code: 'DB_UNAVAILABLE', message: 'Database is unavailable. Check DATABASE_URL and that PostgreSQL is running.' } });
    return;
  }
  console.error(`[error] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: { code: 'INTERNAL', message: config.isProd ? 'Something went wrong' : (anyErr?.message ?? 'Internal error') } });
}

// ---------- Uploads ----------
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(new HttpError(400, 'Only JPEG, PNG or WebP images are allowed', 'UPLOAD_ERROR'));
      return;
    }
    cb(null, true);
  },
});

/** Checks magic bytes so a renamed non-image cannot be uploaded. */
export function assertImageBuffer(buf: Buffer): 'jpg' | 'png' | 'webp' {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  throw new HttpError(400, 'The uploaded file is not a valid image', 'UPLOAD_ERROR');
}
