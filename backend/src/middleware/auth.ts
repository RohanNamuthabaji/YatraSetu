import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { one } from '../db/pool.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export type Role = 'USER' | 'TEMPLE_ADMIN' | 'SUPER_ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface TokenPayload {
  sub: string;
  role: Role;
  tv: number;
}

export function signToken(user: { id: string; role: Role; token_version: number }): string {
  return jwt.sign({ sub: user.id, role: user.role, tv: user.token_version } satisfies TokenPayload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    issuer: 'yatrasetu',
  });
}

async function resolveUser(req: Request): Promise<AuthUser | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { issuer: 'yatrasetu' }) as unknown as TokenPayload;
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  // Re-load from DB so role changes, deactivation and logout (token_version bump) take effect immediately.
  const row = await one<{ id: string; email: string; full_name: string; role: Role; is_active: boolean; token_version: number }>(
    `SELECT u.id, u.email, u.full_name, r.name AS role, u.is_active, u.token_version
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
    [payload.sub],
  );
  if (!row || !row.is_active || row.token_version !== payload.tv) throw unauthorized('Your session is no longer valid. Please log in again.');
  return { id: row.id, email: row.email, fullName: row.full_name, role: row.role };
}

/** Attaches req.user when a valid token is present; never rejects. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    req.user = (await resolveUser(req)) ?? undefined;
  } catch {
    req.user = undefined;
  }
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await resolveUser(req);
  if (!user) throw unauthorized();
  req.user = user;
  next();
}

export function requireRole(...roles: Role[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    await requireAuth(req, res, () => undefined);
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Temple admins may only act on temples assigned to them. Super admins may act on any temple. */
export async function assertTempleAccess(user: AuthUser, templeId: number): Promise<void> {
  if (user.role === 'SUPER_ADMIN') return;
  if (user.role !== 'TEMPLE_ADMIN') throw forbidden();
  const row = await one('SELECT 1 FROM admin_assignments WHERE user_id = $1 AND temple_id = $2', [user.id, templeId]);
  if (!row) throw forbidden('This temple is not assigned to your account.');
}
