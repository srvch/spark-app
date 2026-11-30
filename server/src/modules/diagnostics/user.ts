import type { FastifyRequest } from 'fastify';
import jwt from 'jsonwebtoken';
import { SESSION_COOKIE } from '../../lib/auth';
import { config } from '../../config';

/** The signed-in user's id if the request carries a valid token, otherwise null. Never throws. */
export async function userIdFromRequest(req: FastifyRequest): Promise<string | null> {
  const header = req.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const token = req.cookies?.[SESSION_COOKIE] ?? bearer;
  if (!token) return null;
  try {
    return (jwt.verify(token, config.jwtSecret) as { sub: string }).sub;
  } catch {
    return null;
  }
}
