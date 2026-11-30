import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { requireAdmin } from '../../lib/auth';
import { userIdFromRequest } from './user';

const errorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).default(''),
  context: z.string().max(200).default(''),
  appVersion: z.string().max(40).default(''),
});

/** Crash reports from the phone app, and the admin list of them. Reports are short and never include tokens or messages. */
export function registerDiagnosticsRoutes(app: FastifyInstance, deps: Deps): void {
  // Signed-in or not: a crash can happen before sign-in. The optional user is kept only if the token is valid.
  app.post('/client-errors', async (req, reply) => {
    const e = errorSchema.parse(req.body);
    const userId = await userIdFromRequest(req);
    await deps.db.query(
      'INSERT INTO client_errors (user_id, message, stack, context, app_version) VALUES ($1, $2, $3, $4, $5)',
      [userId, e.message, e.stack, e.context, e.appVersion],
    );
    req.log.warn({ clientError: e.message, context: e.context }, 'client error');
    return reply.status(201).send({ ok: true });
  });

  app.get('/admin/client-errors', { preHandler: requireAdmin(deps.db) }, async () => {
    const { rows } = await deps.db.query(
      'SELECT id, message, context, app_version, created_at, left(stack, 800) AS stack FROM client_errors ORDER BY created_at DESC LIMIT 100',
    );
    return { items: rows.map((r) => ({ ...r, createdAt: new Date(r.created_at).toISOString() })) };
  });
}
