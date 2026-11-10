import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { z } from 'zod';
import { CATEGORIES, createSparkSchema, updateSparkSchema } from './schema';
import { cancelSpark, createSpark, getSpark, listMine, listNearby, updateSpark } from './service';

const nearbySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusM: z.coerce.number().min(100).max(50_000).default(5000),
  category: z.enum(CATEGORIES).optional(),
});

export function registerSparkRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/sparks', { preHandler: requireAuth }, async (req) => {
    const q = nearbySchema.parse(req.query);
    return listNearby(deps, req.userId, q);
  });

  app.get('/sparks/mine', { preHandler: requireAuth }, async (req) => listMine(deps, req.userId));

  app.get('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    return getSpark(deps, req.userId, (req.params as { id: string }).id);
  });

  app.post('/sparks', { preHandler: requireAuth }, async (req, reply) => {
    const input = createSparkSchema.parse(req.body);
    const id = await createSpark(deps, req.userId, input);
    return reply.status(201).send({ id });
  });

  app.patch('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    const patch = updateSparkSchema.parse(req.body);
    await updateSpark(deps, req.userId, (req.params as { id: string }).id, patch);
    return { ok: true };
  });

  app.post('/sparks/:id/cancel', { preHandler: requireAuth }, async (req) => {
    await cancelSpark(deps, req.userId, (req.params as { id: string }).id);
    return { ok: true };
  });
}
