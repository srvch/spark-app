import type { Deps } from '../../deps';
import { withNotifications, type NotificationType } from '../notifications/service';

interface Window {
  kind: Extract<NotificationType, 'reminder_60' | 'reminder_15'>;
  /** Send when the Spark starts more than `fromMin` and at most `toMin` minutes from now. */
  fromMin: number;
  toMin: number;
}

// A late "in 1 hour" is skipped once the Spark is under 30 minutes away: the 15-minute reminder covers it.
const WINDOWS: Window[] = [
  { kind: 'reminder_60', fromMin: 30, toMin: 60 },
  { kind: 'reminder_15', fromMin: 0, toMin: 15 },
];

/**
 * Sends every reminder that is due. Safe to run as often as you like and from several processes:
 * the (spark, user, kind) record is inserted in the same transaction as the notification, so nobody gets one twice.
 * Returns how many reminders were sent.
 */
export async function runReminders(deps: Deps, now = new Date()): Promise<number> {
  let sent = 0;
  for (const w of WINDOWS) {
    const due = await deps.db.query(
      `SELECT s.id AS spark_id, s.title, u.id AS user_id
       FROM sparks s
       JOIN users u ON u.notify_reminders
         AND (u.id = s.host_id OR EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = s.id AND j.user_id = u.id AND j.status = 'joined'))
       WHERE s.status = 'active'
         AND s.starts_at >  $1::timestamptz + make_interval(mins => $2)
         AND s.starts_at <= $1::timestamptz + make_interval(mins => $3)
         AND NOT EXISTS (SELECT 1 FROM reminders_sent r WHERE r.spark_id = s.id AND r.user_id = u.id AND r.kind = $4)`,
      [now, w.fromMin, w.toMin, w.kind],
    );
    if (due.rows.length === 0) continue;
    await withNotifications(deps, async (c, notify) => {
      for (const r of due.rows) {
        const ins = await c.query(
          'INSERT INTO reminders_sent (spark_id, user_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
          [r.spark_id, r.user_id, w.kind],
        );
        if (ins.rowCount === 1) {
          notify({ userId: r.user_id, type: w.kind, sparkId: r.spark_id, sparkTitle: r.title });
          sent++;
        }
      }
    });
  }
  return sent;
}
