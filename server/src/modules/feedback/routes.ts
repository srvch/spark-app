import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAdmin, requireAuth } from '../../lib/auth';

const SUBMITS_PER_HOUR = 5;

const submitSchema = z.object({
  kind: z.enum(['feature', 'bug']),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(10).max(2000),
  page: z.string().trim().max(200).optional(),
});
const statusSchema = z.object({ status: z.enum(['open', 'done']) });

export function registerFeedbackRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/feedback', { preHandler: requireAuth }, async (req, reply) => {
    const f = submitSchema.parse(req.body);
    const key = `feedback:rl:${req.userId}`;
    const res = await deps.redis.multi().incr(key).expire(key, 3600, 'NX').exec();
    if (Number(res?.[0]?.[1] ?? 0) > SUBMITS_PER_HOUR) {
      throw new AppError(429, 'rate_limited', 'You have sent a lot of feedback. Try again in an hour.');
    }
    await deps.db.query(
      'INSERT INTO feedback (user_id, kind, title, body, page) VALUES ($1, $2, $3, $4, $5)',
      [req.userId, f.kind, f.title, f.body, f.page ?? null],
    );
    return reply.status(201).send({ ok: true });
  });

  const admin = requireAdmin(deps.db);

  app.get('/admin/feedback', { preHandler: admin }, async () => {
    const { rows } = await deps.db.query(
      `SELECT f.id, f.kind, f.title, f.body, f.page, f.status, f.created_at, u.display_name AS author
       FROM feedback f JOIN users u ON u.id = f.user_id
       WHERE f.status = 'open' ORDER BY f.created_at DESC LIMIT 200`,
    );
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      page: r.page,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      author: r.author,
    }));
  });

  app.patch('/admin/feedback/:id', { preHandler: admin }, async (req) => {
    const { status } = statusSchema.parse(req.body);
    const res = await deps.db.query('UPDATE feedback SET status = $1 WHERE id = $2', [status, (req.params as { id: string }).id]);
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Feedback not found');
    return { ok: true };
  });
}
