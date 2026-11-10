import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';

const searchSchema = z.object({ q: z.string().trim().min(2).max(100) });
const reverseSchema = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

const LIMIT_PER_MIN = 60;

async function limit(deps: Deps, userId: string): Promise<void> {
  const key = `geo:rl:${userId}`;
  const res = await deps.redis.multi().incr(key).expire(key, 60, 'NX').exec();
  const n = Number(res?.[0]?.[1] ?? 0);
  if (n > LIMIT_PER_MIN) throw new AppError(429, 'rate_limited', 'Too many place searches. Try again in a minute.');
}

export function registerGeoRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/geocode/search', { preHandler: requireAuth }, async (req) => {
    const { q } = searchSchema.parse(req.query);
    await limit(deps, req.userId);
    return deps.geocoder.search(q);
  });

  app.get('/geocode/reverse', { preHandler: requireAuth }, async (req) => {
    const { lat, lng } = reverseSchema.parse(req.query);
    await limit(deps, req.userId);
    return deps.geocoder.reverse(lat, lng);
  });
}
