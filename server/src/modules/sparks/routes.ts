import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import { audit, track } from '../../lib/telemetry';
import type { Deps } from '../../deps';
import { z } from 'zod';
import { CATEGORIES, createSparkRequestSchema, updateSparkSchema } from './schema';
import { AppError } from '../../errors';
import { notifyFollowers } from '../follows/service';
import { buildIcs } from './calendar';
import { endSeries } from './series';
import { cancelSpark, createSpark, getSpark, listMine, listNearby, updateSpark } from './service';
import { feedSchema, listFeed } from './feed';
import { checkPassport } from '../../lib/passport';

const nearbySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusM: z.coerce.number().min(100).max(50_000).default(5000),
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().max(80).optional(),
  when: z.enum(['any', 'now', 'today', 'weekend']).default('any'),
  verifiedOnly: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  hasSpots: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  sort: z.enum(['soonest', 'nearest', 'spots']).default('nearest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export function registerSparkRoutes(app: FastifyInstance, deps: Deps): void {
  // Cursor-paged list for the Starting soon screen: { items, nextCursor, total }.
  app.get('/sparks/feed', { preHandler: requireAuth }, async (req) => {
    const q = feedSchema.parse(req.query);
    await checkPassport(deps, req.userId, { lat: q.lat, lng: q.lng });
    return listFeed(deps, req.userId, q);
  });

  // A Spark's cover picture. Public like the share page, since it is only shown on a Spark people can see.
  app.get('/sparks/:id/cover', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const { rows } = await deps.db.query('SELECT cover FROM sparks WHERE id = $1', [id]);
    const match = typeof rows[0]?.cover === 'string' ? /^data:(image\/(?:jpeg|png));base64,(.*)$/.exec(rows[0].cover) : null;
    if (!match) return reply.status(404).send({ code: 'not_found', message: 'No cover picture' });
    reply.header('content-type', match[1]).header('cache-control', 'public, max-age=3600');
    return reply.send(Buffer.from(match[2], 'base64'));
  });

  app.get('/sparks', { preHandler: requireAuth }, async (req) => {
    const q = nearbySchema.parse(req.query);
    await checkPassport(deps, req.userId, { lat: q.lat, lng: q.lng });
    return listNearby(deps, req.userId, q);
  });

  app.get('/sparks/mine', { preHandler: requireAuth }, async (req) => listMine(deps, req.userId));

  app.get('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    return getSpark(deps, req.userId, (req.params as { id: string }).id);
  });

  app.get('/sparks/:id/calendar.ics', { preHandler: requireAuth }, async (req, reply) => {
    const spark = await getSpark(deps, req.userId, (req.params as { id: string }).id);
    if (spark.myStatus !== 'host' && spark.myStatus !== 'joined') {
      throw new AppError(403, 'not_member', 'Only people in this Spark can add it to a calendar');
    }
    const file = buildIcs({ ...spark, cancelled: spark.status === 'cancelled' });
    return reply
      .header('content-type', 'text/calendar; charset=utf-8')
      .header('content-disposition', 'attachment; filename="spark.ics"')
      .send(file);
  });

  app.post('/sparks/:id/end-series', { preHandler: requireAuth }, async (req) => {
    await endSeries(deps, req.userId, (req.params as { id: string }).id);
    return { ok: true };
  });

  app.post('/sparks', { preHandler: requireAuth }, async (req, reply) => {
    const { repeat, ...input } = createSparkRequestSchema.parse(req.body);
    const id = await createSpark(deps, req.userId, input, new Date(), repeat);
    await deps.db.query('UPDATE sparks SET access_needs = $2 WHERE id = $1', [id, [...new Set(input.accessNeeds ?? [])]]);
    await notifyFollowers(deps, id);
    return reply.status(201).send({ id });
  });

  app.patch('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    const patch = updateSparkSchema.parse(req.body);
    await updateSpark(deps, req.userId, (req.params as { id: string }).id, patch);
    return { ok: true };
  });

  app.post('/sparks/:id/cancel', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    await cancelSpark(deps, req.userId, sparkId);
    await track(deps.db, 'spark_cancelled', req.userId);
    await audit(deps.db, req.userId, 'spark_cancelled', { type: 'spark', id: sparkId });
    return { ok: true };
  });
}
