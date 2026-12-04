import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { requireAdmin } from '../../lib/auth';

/** Admin-only views of the analytics events and the audit log. Both are read-only. */
export function registerTelemetryRoutes(app: FastifyInstance, deps: Deps): void {
  const admin = requireAdmin(deps.db);

  // Counts of each event over the last N days (default 30, at most 365).
  app.get('/admin/analytics', { preHandler: admin }, async (req) => {
    const days = Math.min(Math.max(Number((req.query as { days?: string }).days ?? 30) || 30, 1), 365);
    const { rows } = await deps.db.query(
      `SELECT name, count(*)::int AS total, count(DISTINCT user_id)::int AS people
         FROM analytics_events
        WHERE created_at > now() - make_interval(days => $1)
        GROUP BY name
        ORDER BY total DESC`,
      [days],
    );
    return { days, events: rows };
  });

  // The most recent audit entries, newest first, with the admin's display name.
  app.get('/admin/audit-log', { preHandler: admin }, async (req) => {
    const limit = Math.min(Math.max(Number((req.query as { limit?: string }).limit ?? 100) || 100, 1), 500);
    const { rows } = await deps.db.query(
      `SELECT a.id, a.action, a.target_type AS "targetType", a.target_id AS "targetId", a.meta,
              a.created_at AS "createdAt", u.display_name AS "actorName"
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.actor_id
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $1`,
      [limit],
    );
    return rows;
  });
}
