import { limitAction } from '../../lib/ratelimit';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { requireAdmin, requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';

const HOUR_MS = 3_600_000;
const sosSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/**
 * SOS at a Spark. Only people who joined can send one, and only from two hours before the Spark
 * until an hour after it ends (the same window as live location). The host is told straight away,
 * with the location if the phone sent one. The app always shows the emergency number too:
 * this alert reaches a person, not the police.
 */
export function registerSosRoutes(app: FastifyInstance, deps: Deps): void {
  // Admins see every alert that is still open, newest first, with the place to look at.
  app.get('/admin/sos', { preHandler: requireAdmin(deps.db) }, async () => {
    const { rows } = await deps.db.query(
      `SELECT a.id, a.created_at, a.lat, a.lng, u.display_name AS sender, s.title AS spark_title, s.id AS spark_id, hu.display_name AS host_name
       FROM sos_alerts a
       JOIN users u ON u.id = a.user_id
       JOIN sparks s ON s.id = a.spark_id
       JOIN users hu ON hu.id = s.host_id
       WHERE a.resolved_at IS NULL
       ORDER BY a.created_at DESC
       LIMIT 200`,
    );
    return {
      alerts: rows.map((r) => ({
        id: r.id,
        createdAt: new Date(r.created_at).toISOString(),
        lat: r.lat,
        lng: r.lng,
        sender: r.sender,
        sparkId: r.spark_id,
        sparkTitle: r.spark_title,
        hostName: r.host_name,
      })),
    };
  });

  app.post('/sparks/:id/sos', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    await limitAction(deps, `rl:sos:${req.userId}`, 10, 3600);
    const p = sosSchema.parse(req.body ?? {});
    const { rows } = await deps.db.query(
      `SELECT s.title, s.starts_at, s.ends_at, j.status
       FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id AND j.user_id = $2 WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (rows[0].status !== 'joined') throw new AppError(403, 'not_member', 'Only people in this Spark can send an SOS');
    const now = Date.now();
    if (now < new Date(rows[0].starts_at).getTime() - 2 * HOUR_MS || now > new Date(rows[0].ends_at).getTime() + HOUR_MS) {
      throw new AppError(422, 'not_now', 'SOS works from two hours before the Spark until an hour after it ends');
    }

    return withNotifications(deps, async (c, notify) => {
      const ins = await c.query(
        `INSERT INTO sos_alerts (user_id, spark_id, lat, lng) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, spark_id) WHERE resolved_at IS NULL DO NOTHING RETURNING id`,
        [req.userId, sparkId, p.lat ?? null, p.lng ?? null],
      );
      // Already open: nothing new to tell the host.
      if (ins.rowCount === 0) return { ok: true, alreadyOpen: true };
      const host = await c.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
      notify({ userId: host.rows[0].host_id, type: 'sos', sparkId, sparkTitle: rows[0].title });
      return { ok: true, alreadyOpen: false };
    });
  });

  app.post('/sparks/:id/sos/resolve', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    return withNotifications(deps, async (c, notify) => {
      const res = await c.query(
        `UPDATE sos_alerts SET resolved_at = now() WHERE user_id = $1 AND spark_id = $2 AND resolved_at IS NULL RETURNING id`,
        [req.userId, sparkId],
      );
      if (res.rowCount === 0) return { ok: true, wasOpen: false };
      const sp = await c.query('SELECT host_id, title FROM sparks WHERE id = $1', [sparkId]);
      notify({ userId: sp.rows[0].host_id, type: 'sos_resolved', sparkId, sparkTitle: sp.rows[0].title });
      return { ok: true, wasOpen: true };
    });
  });

  // Whether you have an SOS open on this Spark, so the app can offer "I'm safe" after a restart.
  app.get('/sparks/:id/sos', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query(
      'SELECT EXISTS (SELECT 1 FROM sos_alerts WHERE user_id = $1 AND spark_id = $2 AND resolved_at IS NULL) AS open',
      [req.userId, sparkId],
    );
    return { open: rows[0].open === true };
  });
}
