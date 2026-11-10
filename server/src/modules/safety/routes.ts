import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { requireAdmin, requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';

const reportSchema = z.object({
  targetType: z.enum(['spark', 'user']),
  targetId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});
const blockSchema = z.object({ userId: z.string().uuid() });
const statusSchema = z.object({ status: z.enum(['reviewed', 'dismissed']) });
const listSchema = z.object({ status: z.enum(['open', 'reviewed', 'dismissed']).default('open') });

export function registerSafetyRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/reports', { preHandler: requireAuth }, async (req, reply) => {
    const r = reportSchema.parse(req.body);
    const table = r.targetType === 'spark' ? 'sparks' : 'users';
    const found = await deps.db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [r.targetId]);
    if (found.rowCount === 0) throw new AppError(404, 'not_found', 'Target not found');
    await deps.db.query(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES ($1, $2, $3, $4)',
      [req.userId, r.targetType, r.targetId, r.reason],
    );
    return reply.status(201).send({ ok: true });
  });

  app.post('/blocks', { preHandler: requireAuth }, async (req) => {
    const { userId } = blockSchema.parse(req.body);
    if (userId === req.userId) throw new AppError(422, 'invalid_block', 'You cannot block yourself');
    const found = await deps.db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (found.rowCount === 0) throw new AppError(404, 'not_found', 'User not found');
    await deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.userId, userId]);
    return { ok: true };
  });

  app.delete('/blocks/:userId', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [
      req.userId,
      (req.params as { userId: string }).userId,
    ]);
    return { ok: true };
  });

  const admin = requireAdmin(deps.db);

  app.get('/admin/reports', { preHandler: admin }, async (req) => {
    const { status } = listSchema.parse(req.query);
    const { rows } = await deps.db.query(
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, u.display_name AS reporter_name
       FROM reports r JOIN users u ON u.id = r.reporter_id
       WHERE r.status = $1 ORDER BY r.created_at ASC LIMIT 200`,
      [status],
    );
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
      reporterName: r.reporter_name,
    }));
  });

  app.patch('/admin/reports/:id', { preHandler: admin }, async (req) => {
    const { status } = statusSchema.parse(req.body);
    const res = await deps.db.query('UPDATE reports SET status = $1 WHERE id = $2', [
      status,
      (req.params as { id: string }).id,
    ]);
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Report not found');
    return { ok: true };
  });
}
