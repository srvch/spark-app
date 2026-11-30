import { tx } from '../../db';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';

const WEEK_MS = 7 * 86_400_000;
const LEAD_MS = 7 * 86_400_000; // Sparks can only start within a week, so an occurrence appears when it comes that close

/**
 * Creates the next occurrence of every weekly series whose next date is now within a week.
 * Safe to run often and from several processes (rows are locked with SKIP LOCKED).
 * Weeks that were missed (for example the server was down) are skipped, never created late.
 * Returns how many Sparks were created.
 */
export async function generateDueOccurrences(deps: Deps, now = new Date()): Promise<number> {
  const horizon = new Date(now.getTime() + LEAD_MS);
  const { rows: due } = await deps.db.query(
    `SELECT id FROM spark_series WHERE status = 'active' AND next_starts_at <= $1 ORDER BY next_starts_at LIMIT 200`,
    [horizon],
  );
  let created = 0;
  for (const { id } of due) {
    const made = await withNotifications(deps, async (c, notify) => {
      const { rows } = await c.query(
        `SELECT sr.*, (u.suspended_at IS NOT NULL) AS host_suspended FROM spark_series sr JOIN users u ON u.id = sr.host_id
         WHERE sr.id = $1 AND sr.status = 'active' AND sr.next_starts_at <= $2 FOR UPDATE OF sr SKIP LOCKED`,
        [id, horizon],
      );
      const s = rows[0];
      if (!s) return false;
      if (s.host_suspended) {
        await c.query(`UPDATE spark_series SET status = 'ended' WHERE id = $1`, [id]);
        return false;
      }

      let next = new Date(s.next_starts_at);
      let remaining: number | null = s.remaining;
      // skip weeks that already passed
      while (next.getTime() <= now.getTime() && (remaining === null || remaining > 0)) {
        next = new Date(next.getTime() + WEEK_MS);
        if (remaining !== null) remaining -= 1;
      }
      if (remaining !== null && remaining <= 0 && next.getTime() <= now.getTime()) {
        await c.query(`UPDATE spark_series SET status = 'ended', remaining = 0 WHERE id = $1`, [id]);
        return false;
      }
      if (next.getTime() > horizon.getTime()) {
        await c.query('UPDATE spark_series SET next_starts_at = $2, remaining = $3 WHERE id = $1', [id, next, remaining]);
        return false;
      }

      const prev = await c.query(
        `SELECT id FROM sparks WHERE series_id = $1 ORDER BY starts_at DESC LIMIT 1`,
        [id],
      );
      const ends = new Date(next.getTime() + s.duration_min * 60_000);
      const ins = await c.query(
        `INSERT INTO sparks (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
           starts_at, duration_min, ends_at, capacity, join_mode, skill, audience, series_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id`,
        [s.host_id, s.title, s.description, s.category, s.exact_point, s.fuzzed_point, s.area_label, s.venue_text,
          next, s.duration_min, ends, s.capacity, s.join_mode, s.skill, s.audience, id],
      );
      const sparkId = ins.rows[0].id as string;
      await c.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, s.host_id]);

      if (prev.rows[0]) {
        const regulars = await c.query(
          `SELECT u.id FROM joins j JOIN users u ON u.id = j.user_id
           WHERE j.spark_id = $1 AND j.status = 'joined' AND u.id <> $2 AND u.notify_follows AND u.suspended_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $2))`,
          [prev.rows[0].id, s.host_id],
        );
        // People who asked to hear about this series get the news too, even if they did not go last time.
        const subscribers = await c.query(
          `SELECT u.id FROM series_subscriptions ss JOIN users u ON u.id = ss.user_id
           WHERE ss.series_id = $1 AND u.id <> $2 AND u.notify_follows AND u.suspended_at IS NULL`,
          [id, s.host_id],
        );
        const notified = new Set<string>();
        for (const r of [...regulars.rows, ...subscribers.rows]) {
          if (notified.has(r.id)) continue;
          notified.add(r.id);
          notify({ userId: r.id, type: 'series_next', sparkId, sparkTitle: s.title });
        }
      }

      const left = remaining === null ? null : remaining - 1;
      await c.query(
        `UPDATE spark_series SET next_starts_at = $2, remaining = $3, status = $4 WHERE id = $1`,
        [id, new Date(next.getTime() + WEEK_MS), left, left !== null && left <= 0 ? 'ended' : 'active'],
      );
      return true;
    });
    if (made) created += 1;
  }
  return created;
}

/** The host stops a repeating Spark: no more occurrences, and the ones that have not started are cancelled. */
export async function endSeries(deps: Deps, hostId: string, sparkId: string, now = new Date()): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const { rows } = await c.query('SELECT host_id, series_id FROM sparks WHERE id = $1', [sparkId]);
    const spark = rows[0];
    if (!spark) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (!spark.series_id) throw new AppError(422, 'not_recurring', 'This Spark does not repeat');

    await c.query(`UPDATE spark_series SET status = 'ended' WHERE id = $1`, [spark.series_id]);
    const upcoming = await c.query(
      `UPDATE sparks SET status = 'cancelled', updated_at = now()
       WHERE series_id = $1 AND status = 'active' AND starts_at > $2 RETURNING id`,
      [spark.series_id, now],
    );
    for (const sp of upcoming.rows) {
      const members = await c.query(
        `SELECT user_id FROM joins WHERE spark_id = $1 AND status IN ('joined','requested','waitlisted') AND user_id <> $2`,
        [sp.id, hostId],
      );
      for (const m of members.rows) notify({ userId: m.user_id, type: 'spark_cancelled', sparkId: sp.id });
    }
  });
}
