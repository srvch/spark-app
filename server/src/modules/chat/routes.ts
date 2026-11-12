import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { requireAuth } from '../../lib/auth';
import { listMessages, messageSchema, postMessage } from './service';

const listSchema = z.object({
  after: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export function registerChatRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/sparks/:id/messages', { preHandler: requireAuth }, async (req) => {
    const q = listSchema.parse(req.query);
    return listMessages(deps, req.userId, (req.params as { id: string }).id, q);
  });

  app.post('/sparks/:id/messages', { preHandler: requireAuth }, async (req, reply) => {
    const { body } = messageSchema.parse(req.body);
    const message = await postMessage(deps, req.userId, (req.params as { id: string }).id, body);
    return reply.status(201).send(message);
  });
}
