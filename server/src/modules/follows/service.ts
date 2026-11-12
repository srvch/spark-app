import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';

export const MAX_FOLLOWS = 20;

/**
 * Tells people who follow the host, or who follow this category near the Spark, that it exists.
 * Everyone gets at most one notification; the host, people with follow alerts off, suspended people
 * and anyone blocked either way are skipped. Never throws: the Spark is already created.
 */
export async function notifyFollowers(deps: Deps, sparkId: string): Promise<void> {
  try {
    const { rows } = await deps.db.query(
      `SELECT DISTINCT u.id, s.title
       FROM sparks s
       JOIN follows f ON (f.kind = 'host' AND f.target = s.host_id::text)
                      OR (f.kind = 'category' AND f.target = s.category AND f.lat IS NOT NULL
                          AND ST_DWithin(s.fuzzed_point, ST_SetSRID(ST_MakePoint(f.lng, f.lat), 4326)::geography, f.radius_km * 1000))
       JOIN users u ON u.id = f.user_id
       WHERE s.id = $1 AND s.status = 'active' AND u.id <> s.host_id AND u.notify_follows AND u.suspended_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = s.host_id AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = s.host_id))`,
      [sparkId],
    );
    if (rows.length === 0) return;
    await withNotifications(deps, async (_c, notify) => {
      for (const r of rows) notify({ userId: r.id, type: 'followed_spark', sparkId, sparkTitle: r.title });
    });
  } catch (err) {
    console.warn('follow notifications failed', err);
  }
}
