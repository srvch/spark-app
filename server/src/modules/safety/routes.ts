import { limitAction } from '../../lib/ratelimit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { requireAdmin, requireAuth } from '../../lib/auth';
import { failingJobs } from '../../lib/jobHealth';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';

export const REPORT_REASONS = ['spam', 'unsafe', 'harassment', 'other'] as const;
/** Reports from different people about the same thing that put it at the top of the admin queue. */
export const FLAG_AFTER_REPORTS = 3;
const REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  spam: 'Spam or scam',
  unsafe: 'Feels unsafe',
  harassment: 'Harassment or abuse',
  other: 'Something else',
};

const reportSchema = z
  .object({
    targetType: z.enum(['spark', 'user', 'message']),
    targetId: z.string().uuid(),
    reasonCode: z.enum(REPORT_REASONS).optional(),
    reason: z.string().trim().max(500).default(''),
  })
  .refine((v) => v.reasonCode !== undefined || v.reason.length > 0, { message: 'Say why you are reporting this' });
const actionSchema = z.object({ action: z.enum(['cancel_spark', 'suspend_user', 'unsuspend_user', 'hide_message']) });
const blockSchema = z.object({ userId: z.string().uuid() });
const statusSchema = z.object({ status: z.enum(['reviewed', 'dismissed']) });
const listSchema = z.object({ status: z.enum(['open', 'reviewed', 'dismissed']).default('open') });

export function registerSafetyRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/reports', { preHandler: requireAuth }, async (req, reply) => {
    await limitAction(deps, `rl:report:${req.userId}`, 20, 3600);
    const r = reportSchema.parse(req.body);
    if (r.targetType === 'message') {
      const { rows } = await deps.db.query(
        `SELECT s.host_id, (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $2) AS my_join
         FROM messages m JOIN sparks s ON s.id = m.spark_id WHERE m.id = $1`,
        [r.targetId, req.userId],
      );
      if (!rows[0]) throw new AppError(404, 'not_found', 'Target not found');
      if (rows[0].host_id !== req.userId && rows[0].my_join !== 'joined') {
        throw new AppError(403, 'not_member', 'Only people in this Spark can report its messages');
      }
    } else {
      const table = r.targetType === 'spark' ? 'sparks' : 'users';
      const found = await deps.db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [r.targetId]);
      if (found.rowCount === 0) throw new AppError(404, 'not_found', 'Target not found');
    }
    const code = r.reasonCode ?? 'other';
    const ins = await deps.db.query(
      `INSERT INTO reports (reporter_id, target_type, target_id, reason, reason_code) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (reporter_id, target_type, target_id) WHERE status = 'open' DO NOTHING RETURNING id`,
      [req.userId, r.targetType, r.targetId, r.reason || REASON_LABEL[code], code],
    );
    // A repeat report of the same thing is accepted but not stored twice.
    return reply.status(ins.rowCount === 0 ? 200 : 201).send({ ok: true });
  });

  app.post('/blocks', { preHandler: requireAuth }, async (req) => {
    const { userId } = blockSchema.parse(req.body);
    if (userId === req.userId) throw new AppError(422, 'invalid_block', 'You cannot block yourself');
    const found = await deps.db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (found.rowCount === 0) throw new AppError(404, 'not_found', 'User not found');
    await deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.userId, userId]);
    return { ok: true };
  });

  app.get('/blocks', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      'SELECT b.blocked_id AS user_id, u.display_name FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = $1 ORDER BY u.display_name',
      [req.userId],
    );
    return { blocked: rows.map((r) => ({ userId: r.user_id, displayName: r.display_name })) };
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
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.reason_code, r.status, r.created_at, u.display_name AS reporter_name,
         (SELECT count(*)::int FROM reports o WHERE o.target_type = r.target_type AND o.target_id = r.target_id AND o.status = r.status) AS report_count,
         CASE r.target_type
           WHEN 'spark' THEN (SELECT json_build_object('title', s.title, 'hostName', hu.display_name, 'status', s.status)
                              FROM sparks s JOIN users hu ON hu.id = s.host_id WHERE s.id = r.target_id)
           WHEN 'user' THEN (SELECT json_build_object('displayName', tu.display_name, 'bio', tu.bio, 'suspended', tu.suspended_at IS NOT NULL)
                             FROM users tu WHERE tu.id = r.target_id)
           WHEN 'message' THEN (SELECT json_build_object('body', m.body, 'sparkTitle', ms.title, 'authorName', mu.display_name, 'hidden', m.hidden_at IS NOT NULL)
                                FROM messages m JOIN sparks ms ON ms.id = m.spark_id JOIN users mu ON mu.id = m.user_id WHERE m.id = r.target_id)
         END AS preview
       FROM reports r JOIN users u ON u.id = r.reporter_id
       WHERE r.status = $1 ORDER BY report_count DESC, r.created_at ASC LIMIT 200`,
      [status],
    );
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      reasonCode: r.reason_code,
      status: r.status,
      createdAt: r.created_at,
      reporterName: r.reporter_name,
      reportCount: r.report_count,
      // Many people have reported this, so it is looked at first. An admin still decides what to do.
      flagged: r.report_count >= FLAG_AFTER_REPORTS,
      preview: r.preview,
    }));
  });

  app.patch('/admin/reports/:id', { preHandler: admin }, async (req) => {
    const { status } = statusSchema.parse(req.body);
    const reportId = (req.params as { id: string }).id;
    const res = await deps.db.query('UPDATE reports SET status = $1 WHERE id = $2', [status, reportId]);
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Report not found');
    await deps.db.query(
      'INSERT INTO admin_actions (admin_id, action, report_id) VALUES ($1, $2, $3)',
      [req.userId, `mark_${status}`, reportId],
    );
    return { ok: true };
  });

  // Background steps that have failed since they last worked, for admins to look at.
  app.get('/admin/health', { preHandler: admin }, async () => ({ failing: await failingJobs(deps) }));

  // The record of what admins did, newest first. Read-only: nothing here can be edited.
  app.get('/admin/audit', { preHandler: admin }, async () => {
    const { rows } = await deps.db.query(
      `SELECT x.id, x.action, x.target_type, x.target_id, x.created_at, u.display_name AS admin_name
       FROM admin_actions x JOIN users u ON u.id = x.admin_id ORDER BY x.created_at DESC LIMIT 200`,
    );
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      createdAt: new Date(r.created_at).toISOString(),
      adminName: r.admin_name,
    }));
  });

  // Acts on what was reported, then closes every open report about the same thing.
  const ACTION_TARGET = { cancel_spark: 'spark', suspend_user: 'user', unsuspend_user: 'user', hide_message: 'message' } as const;
  app.post('/admin/reports/:id/action', { preHandler: admin }, async (req) => {
    const { action } = actionSchema.parse(req.body);
    const { rows } = await deps.db.query('SELECT target_type, target_id FROM reports WHERE id = $1', [(req.params as { id: string }).id]);
    const report = rows[0];
    if (!report) throw new AppError(404, 'not_found', 'Report not found');
    if (ACTION_TARGET[action] !== report.target_type) {
      throw new AppError(422, 'invalid_action', `"${action}" does not apply to a reported ${report.target_type}`);
    }
    const targetId = report.target_id as string;

    await withNotifications(deps, async (c, notify) => {
      const cancel = async (sparkId: string) => {
        const res = await c.query(`UPDATE sparks SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status = 'active' RETURNING host_id`, [sparkId]);
        if (res.rowCount === 0) return;
        const members = await c.query(
          `SELECT user_id FROM joins WHERE spark_id = $1 AND status IN ('joined','requested','waitlisted') AND user_id <> $2`,
          [sparkId, res.rows[0].host_id],
        );
        for (const m of members.rows) notify({ userId: m.user_id, type: 'spark_cancelled', sparkId });
      };
      if (action === 'cancel_spark') await cancel(targetId);
      if (action === 'suspend_user') {
        await c.query('UPDATE users SET suspended_at = COALESCE(suspended_at, now()) WHERE id = $1', [targetId]);
        await c.query(`UPDATE spark_series SET status = 'ended' WHERE host_id = $1`, [targetId]);
        const hosted = await c.query(`SELECT id FROM sparks WHERE host_id = $1 AND status = 'active' AND ends_at > now()`, [targetId]);
        for (const sp of hosted.rows) await cancel(sp.id);
      }
      if (action === 'unsuspend_user') await c.query('UPDATE users SET suspended_at = NULL WHERE id = $1', [targetId]);
      if (action === 'hide_message') await c.query('UPDATE messages SET hidden_at = COALESCE(hidden_at, now()) WHERE id = $1', [targetId]);
      await c.query(
        `UPDATE reports SET status = 'reviewed' WHERE target_type = $1 AND target_id = $2 AND status = 'open'`,
        [report.target_type, targetId],
      );
      await c.query(
        'INSERT INTO admin_actions (admin_id, action, report_id, target_type, target_id) VALUES ($1, $2, $3, $4, $5)',
        [req.userId, action, (req.params as { id: string }).id, report.target_type, targetId],
      );
    });
    return { ok: true };
  });
}
