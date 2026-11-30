import type { Deps } from '../../deps';
import { config } from '../../config';
import { withNotifications } from '../notifications/service';

/** How long an SOS can stay open before the host and the admins are told again. */
export const ESCALATE_AFTER_MS = 15 * 60_000;

/**
 * Escalates SOS alerts that are still open after ESCALATE_AFTER_MS: the host and every admin are notified once more.
 * Each alert is escalated at most once. Returns how many alerts were escalated.
 */
export async function runSosEscalation(deps: Deps, now = new Date()): Promise<number> {
  return withNotifications(deps, async (c, notify) => {
    const { rows } = await c.query(
      `SELECT a.id, a.spark_id, s.host_id, s.title
       FROM sos_alerts a JOIN sparks s ON s.id = a.spark_id
       WHERE a.resolved_at IS NULL AND a.escalated_at IS NULL AND a.created_at < $1
       ORDER BY a.created_at
       FOR UPDATE OF a SKIP LOCKED`,
      [new Date(now.getTime() - ESCALATE_AFTER_MS)],
    );
    if (rows.length === 0) return 0;
    const admins = config.adminPhones.length
      ? (await c.query('SELECT id FROM users WHERE phone = ANY($1::text[])', [config.adminPhones])).rows
      : [];
    for (const r of rows) {
      await c.query('UPDATE sos_alerts SET escalated_at = $2 WHERE id = $1', [r.id, now]);
      notify({ userId: r.host_id, type: 'sos', sparkId: r.spark_id, sparkTitle: r.title });
      for (const a of admins) notify({ userId: a.id, type: 'sos', sparkId: r.spark_id, sparkTitle: r.title });
    }
    return rows.length;
  });
}
