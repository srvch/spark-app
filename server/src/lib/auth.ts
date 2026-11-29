import jwt from 'jsonwebtoken';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { AppError } from '../errors';
import type { Db } from '../db';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

export const SESSION_COOKIE = 'spark_session';

export function signSession(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '30d' });
}

export async function requireAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  // Web sends the session cookie; the mobile app sends the same token as a Bearer header.
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const token = req.cookies[SESSION_COOKIE] ?? bearer;
  if (!token) throw new AppError(401, 'unauthenticated', 'Sign in required');
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    req.userId = payload.sub;
  } catch {
    throw new AppError(401, 'unauthenticated', 'Sign in required');
  }
}

export function requireAdmin(db: Db) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireAuth(req, reply);
    const { rows } = await db.query('SELECT phone FROM users WHERE id = $1', [req.userId]);
    if (!rows[0] || !config.adminPhones.includes(rows[0].phone)) {
      throw new AppError(403, 'forbidden', 'Admins only');
    }
  };
}

/** The user id a session token belongs to, or null. Used where headers can't carry the token (WebSocket). */
export function userIdFromToken(token: string): string | null {
  try {
    return (jwt.verify(token, config.jwtSecret) as { sub: string }).sub;
  } catch {
    return null;
  }
}
