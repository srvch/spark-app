import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { requireAuth } from '../../lib/auth';

/**
 * A copy of your own data, as a JSON file. Only your rows are read, and each query lists its columns,
 * so login codes, device tokens, and calendar keys never leave the server.
 */
export function registerExportRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/me/data', { preHandler: requireAuth }, async (req, reply) => {
    const uid = req.userId;
    const q = (sql: string) => deps.db.query(sql, [uid]).then((r) => r.rows);
    const [profile, hosted, joins, messages, reports, blocks, saved, sos] = await Promise.all([
      q(`SELECT phone, display_name, bio, gender, to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth, interests, prompts, plan
         FROM users WHERE id = $1`),
      q(`SELECT title, starts_at, ends_at, status, created_at FROM sparks WHERE host_id = $1 ORDER BY starts_at`),
      q(`SELECT s.title, s.starts_at, j.status, j.checked_in_at, j.created_at
         FROM joins j JOIN sparks s ON s.id = j.spark_id WHERE j.user_id = $1 ORDER BY s.starts_at`),
      q(`SELECT s.title AS spark_title, m.body, m.created_at FROM messages m JOIN sparks s ON s.id = m.spark_id
         WHERE m.user_id = $1 ORDER BY m.created_at`),
      q(`SELECT target_type, reason, status, created_at FROM reports WHERE reporter_id = $1 ORDER BY created_at`),
      q(`SELECT blocked_id, created_at FROM blocks WHERE blocker_id = $1 ORDER BY created_at`),
      q(`SELECT s.title, sv.created_at FROM saved_sparks sv JOIN sparks s ON s.id = sv.spark_id WHERE sv.user_id = $1`),
      q(`SELECT s.title AS spark_title, a.created_at, a.resolved_at FROM sos_alerts a JOIN sparks s ON s.id = a.spark_id WHERE a.user_id = $1`),
    ]);
    const body = {
      exportedAt: new Date().toISOString(),
      profile: profile[0] ?? null,
      hostedSparks: hosted,
      joinedSparks: joins,
      messages,
      reports,
      blocked: blocks,
      savedSparks: saved,
      sosAlerts: sos,
    };
    reply.header('content-disposition', 'attachment; filename="spark-my-data.json"');
    return reply.type('application/json').send(body);
  });
}
