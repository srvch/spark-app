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

/** The database used to check each signed-in request, so a deleted account's token stops working everywhere. */
let sessionDb: Db | null = null;
export function setSessionDb(db: Db): void {
  sessionDb = db;
}

export async function requireAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  // Web sends the session cookie; the mobile app sends the same token as a Bearer header.
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const token = req.cookies[SESSION_COOKIE] ?? bearer;
  if (!token) throw new AppError(401, 'unauthenticated', 'Sign in required');
  let sub: string;
  try {
    sub = (jwt.verify(token, config.jwtSecret) as { sub: string }).sub;
  } catch {
    throw new AppError(401, 'unauthenticated', 'Sign in required');
  }
  // A deleted account keeps its old token, so check the account itself.
  if (sessionDb) {
    const { rows } = await sessionDb.query('SELECT deleted_at FROM users WHERE id = $1', [sub]);
    if (!rows[0] || rows[0].deleted_at) throw new AppError(401, 'unauthenticated', 'Sign in required');
  }
  req.userId = sub;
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
