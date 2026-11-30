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

/**
 * Live location shared with a friend is deleted three days after its share ends.
 * An SOS keeps its alert, but its location is cleared after 90 days.
 */
export async function purgeLiveLocations(db: Db, now = new Date()): Promise<number> {
  const shares = await db.query(
    `DELETE FROM safety_shares WHERE expires_at < $1::timestamptz - interval '3 days'`,
    [now],
  );
  const sos = await db.query(
    `UPDATE sos_alerts SET lat = NULL, lng = NULL
     WHERE created_at < $1::timestamptz - interval '90 days' AND (lat IS NOT NULL OR lng IS NOT NULL)`,
    [now],
  );
  return (shares.rowCount ?? 0) + (sos.rowCount ?? 0);
}

/**
 * Guest accounts that were never used are removed after 30 days: nothing they did is kept,
 * and any guest with a Spark is kept (it has people's plans in it).
 */
export async function purgeStaleGuests(db: Db, now = new Date()): Promise<number> {
  const res = await db.query(
    `UPDATE users SET deleted_at = $1, display_name = NULL, bio = '', avatar = NULL, guest_device = NULL
     WHERE is_guest AND deleted_at IS NULL AND created_at < $1::timestamptz - interval '30 days'
       AND NOT EXISTS (SELECT 1 FROM joins j WHERE j.user_id = users.id)
       AND NOT EXISTS (SELECT 1 FROM sparks s WHERE s.host_id = users.id)`,
    [now],
  );
  return res.rowCount ?? 0;
}

/** Deleted accounts keep their phone number for 30 days (so they can be restored), then the number is freed. */
export async function freeDeletedPhones(db: Db, now = new Date()): Promise<number> {
  const res = await db.query(
    `UPDATE users SET phone = 'deleted:' || id::text
     WHERE deleted_at IS NOT NULL AND deleted_at < $1::timestamptz - interval '30 days' AND phone IS NOT NULL AND phone NOT LIKE 'deleted:%'`,
    [now],
  );
  return res.rowCount ?? 0;
}

export function startRetentionJob(db: Db): NodeJS.Timeout {
  const run = () =>
    Promise.all([purgeExactLocations(db), purgeOldMessages(db), purgeLiveLocations(db), purgeStaleGuests(db), freeDeletedPhones(db)]).catch((err) => console.error('retention job failed', err));
  void run();
  return setInterval(run, 24 * 3_600_000);
}
