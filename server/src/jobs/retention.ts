import type { Db } from '../db';

export async function purgeExactLocations(db: Db, now = new Date()): Promise<number> {
  const res = await db.query(
    `UPDATE sparks SET exact_point = NULL, venue_text = NULL
     WHERE ends_at < $1::timestamptz - interval '30 days'
       AND (exact_point IS NOT NULL OR venue_text IS NOT NULL)`,
    [now],
  );
  return res.rowCount ?? 0;
}

/** Chat messages are kept for 30 days after the Spark ends. */
export async function purgeOldMessages(db: Db, now = new Date()): Promise<number> {
  const res = await db.query(
    `DELETE FROM messages m USING sparks s
     WHERE s.id = m.spark_id AND s.ends_at < $1::timestamptz - interval '30 days'`,
    [now],
  );
  return res.rowCount ?? 0;
}

export function startRetentionJob(db: Db): NodeJS.Timeout {
  const run = () =>
    Promise.all([purgeExactLocations(db), purgeOldMessages(db)]).catch((err) => console.error('retention job failed', err));
  void run();
  return setInterval(run, 24 * 3_600_000);
}
