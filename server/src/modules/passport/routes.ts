import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { requireAuth } from '../../lib/auth';
import { CATEGORIES } from '../sparks/schema';

/**
 * The Spark passport: one stamp per category. A stamp counts the Sparks you joined that have ended
 * (not cancelled). It shows how many times you went and when you first went.
 */
export function registerPassportRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/me/passport', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT s.category, count(*)::int AS count, min(s.starts_at) AS first_at
       FROM joins j JOIN sparks s ON s.id = j.spark_id
       WHERE j.user_id = $1 AND j.status = 'joined' AND s.status = 'active' AND s.ends_at < now()
       GROUP BY s.category`,
      [req.userId],
    );
    const byCategory = new Map<string, { count: number; firstAt: string | null }>();
    for (const r of rows) byCategory.set(r.category, { count: r.count, firstAt: new Date(r.first_at).toISOString() });
    const stamps = CATEGORIES.map((category) => {
      const hit = byCategory.get(category);
      return { category, count: hit?.count ?? 0, firstAt: hit?.firstAt ?? null };
    });
    // Online Sparks also earn an "Online" stamp, on top of the category they belong to.
    const { rows: online } = await deps.db.query(
      `SELECT count(*)::int AS count, min(s.starts_at) AS first_at
       FROM joins j JOIN sparks s ON s.id = j.spark_id
       WHERE j.user_id = $1 AND j.status = 'joined' AND s.status = 'active' AND s.ends_at < now() AND s.format = 'online'`,
      [req.userId],
    );
    const onlineStamp = {
      category: 'online' as const,
      count: online[0].count as number,
      firstAt: online[0].first_at ? new Date(online[0].first_at).toISOString() : null,
    };
    const all = [...stamps, onlineStamp];
    return {
      stamps: all,
      collected: all.filter((s) => s.count > 0).length,
      total: all.length,
      sparks: stamps.reduce((sum, s) => sum + s.count, 0),
    };
  });
}
