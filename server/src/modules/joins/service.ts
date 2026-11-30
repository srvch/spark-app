import { assertCanTakePart } from '../../lib/profile';
import type { PoolClient } from 'pg';
import { tx } from '../../db';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';
import { isAdminOf } from '../sparks/service';
import { assertNotSuspended } from '../../lib/suspension';
import { withNotifications, type NotificationInput } from '../notifications/service';

const JOIN_GRACE_MS = 15 * 60_000;
const CHECK_IN_LEAD_MS = 30 * 60_000;

/** "I'm here" at the venue: from 30 minutes before the start until the Spark ends. The first tap is kept. */
export async function checkIn(deps: Deps, userId: string, sparkId: string, now = new Date()): Promise<void> {
  await tx(deps.db, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.status !== 'active') throw new AppError(410, 'spark_closed', 'This Spark is cancelled or has ended');
    const start = new Date(spark.starts_at).getTime();
    if (now.getTime() < start - CHECK_IN_LEAD_MS || now.getTime() > new Date(spark.ends_at).getTime()) {
      throw new AppError(422, 'checkin_closed', 'Check-in opens 30 minutes before the start');
    }
    const res = await c.query(
      `UPDATE joins SET checked_in_at = COALESCE(checked_in_at, now()) WHERE spark_id = $1 AND user_id = $2 AND status = 'joined'`,
      [sparkId, userId],
    );
    if (res.rowCount === 0) throw new AppError(403, 'not_member', 'Only people in this Spark can check in');
  });
}

async function lockSpark(c: PoolClient, sparkId: string) {
  const { rows } = await c.query('SELECT * FROM sparks WHERE id = $1 FOR UPDATE', [sparkId]);
  if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
  return rows[0];
}

async function isBlockedEitherWay(c: PoolClient, a: string, b: string): Promise<boolean> {
  const { rowCount } = await c.query(
    `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
    [a, b],
  );
  return (rowCount ?? 0) > 0;
}

async function joinedCount(c: PoolClient, sparkId: string): Promise<number> {
  const { rows } = await c.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [sparkId]);
  return rows[0].n;
}

/** 1-based place in the queue: people who joined the waitlist earlier are ahead. */
async function waitPosition(c: PoolClient, sparkId: string, userId: string): Promise<number> {
  const { rows } = await c.query(
    `SELECT count(*)::int AS n FROM joins
     WHERE spark_id = $1 AND status = 'waitlisted'
       AND updated_at <= (SELECT updated_at FROM joins WHERE spark_id = $1 AND user_id = $2)`,
    [sparkId, userId],
  );
  return rows[0].n;
}

/** Moves the people at the front of the waitlist into free places, oldest first, and tells each one. */
export async function promoteWaitlist(c: PoolClient, notify: (n: NotificationInput) => void, sparkId: string, sparkTitle: string): Promise<void> {
  const cap = (await c.query('SELECT capacity FROM sparks WHERE id = $1', [sparkId])).rows[0]?.capacity ?? 0;
  for (;;) {
    if ((await joinedCount(c, sparkId)) >= cap) return;
    const { rows } = await c.query(
      `SELECT user_id FROM joins WHERE spark_id = $1 AND status = 'waitlisted'
       ORDER BY updated_at, user_id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      [sparkId],
    );
    if (rows.length === 0) return;
    await upsertJoin(c, sparkId, rows[0].user_id, 'joined');
    notify({ userId: rows[0].user_id, type: 'waitlist_promoted', sparkId, sparkTitle });
  }
}

const upsertJoin = (c: PoolClient, sparkId: string, userId: string, status: string) =>
  c.query(
    `INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, $3)
     ON CONFLICT (spark_id, user_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
    [sparkId, userId, status],
  );

export async function joinSpark(
  deps: Deps,
  userId: string,
  sparkId: string,
  now = new Date(),
): Promise<{ status: 'joined' | 'requested' } | { status: 'waitlisted'; position: number }> {
  return withNotifications(deps, async (c, notify) => {
    await assertNotSuspended(c, userId);
    await assertCanTakePart(c, userId);
    const spark = await lockSpark(c, sparkId);
    if (await isBlockedEitherWay(c, userId, spark.host_id)) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark.audience === 'women_only') {
      const me = (await c.query('SELECT gender, avatar IS NULL AS no_photo FROM users WHERE id = $1', [userId])).rows[0];
      if (me?.gender !== 'woman') throw new AppError(403, 'women_only', 'This Spark is for women only');
      if (me.no_photo) throw new AppError(403, 'photo_required', 'Add a profile photo to join women-only Sparks');
    }
    if (spark.audience === 'verified') {
      const me = (await c.query('SELECT (phone IS NULL OR is_guest) AS unverified FROM users WHERE id = $1', [userId])).rows[0];
      if (me?.unverified) throw new AppError(403, 'verified_only', 'Only verified members can join this Spark');
    }
    if (spark.status !== 'active' || now.getTime() > new Date(spark.starts_at).getTime() + JOIN_GRACE_MS) {
      throw new AppError(410, 'join_closed', 'This Spark is no longer open to join');
    }

    const existing = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
    if (existing === 'joined' || existing === 'requested') return { status: existing };
    if (existing === 'waitlisted') return { status: 'waitlisted' as const, position: await waitPosition(c, sparkId, userId) };
    if (existing === 'removed' || existing === 'declined') {
      throw new AppError(403, 'join_forbidden', 'You cannot join this Spark');
    }

    if (spark.join_mode === 'approval') {
      await upsertJoin(c, sparkId, userId, 'requested');
      notify({ userId: spark.host_id, type: 'join_requested', sparkId });
      return { status: 'requested' as const };
    }

    if ((await joinedCount(c, sparkId)) >= spark.capacity) {
      // Full: queue up instead of refusing. A place opening later moves the first person in.
      await upsertJoin(c, sparkId, userId, 'waitlisted');
      return { status: 'waitlisted' as const, position: await waitPosition(c, sparkId, userId) };
    }
    await upsertJoin(c, sparkId, userId, 'joined');
    notify({ userId: spark.host_id, type: 'member_joined', sparkId });
    return { status: 'joined' as const };
  });
}

export async function leaveSpark(deps: Deps, userId: string, sparkId: string): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id === userId) throw new AppError(422, 'host_cannot_leave', 'Hosts can cancel the Spark instead');
    const was = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2 FOR UPDATE', [sparkId, userId])).rows[0]?.status;
    await c.query(
      `UPDATE joins SET status = 'left', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested','waitlisted')`,
      [sparkId, userId],
    );
    if (was === 'joined') await promoteWaitlist(c, notify, sparkId, spark.title);
  });
}

export async function decideRequest(
  deps: Deps,
  hostId: string,
  sparkId: string,
  userId: string,
  accept: boolean,
  now = new Date(),
): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (
      spark.status !== 'active' ||
      (accept && now.getTime() > new Date(spark.starts_at).getTime() + JOIN_GRACE_MS)
    ) {
      throw new AppError(410, 'join_closed', 'This Spark is no longer open to join');
    }
    const cur = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
    if (cur !== 'requested') throw new AppError(404, 'not_found', 'No pending request from this user');

    if (accept) {
      if (await isBlockedEitherWay(c, hostId, userId)) throw new AppError(404, 'not_found', 'No pending request from this user');
      if ((await joinedCount(c, sparkId)) >= spark.capacity) throw new AppError(409, 'spark_full', 'This Spark is full');
      await upsertJoin(c, sparkId, userId, 'joined');
      notify({ userId, type: 'request_accepted', sparkId });
    } else {
      await upsertJoin(c, sparkId, userId, 'declined');
      notify({ userId, type: 'request_declined', sparkId });
    }
  });
}

/** The host can remove any member. An admin can remove members who are not admins. Nobody removes the host. */
export async function removeMember(deps: Deps, actorId: string, sparkId: string, userId: string): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    const isHost = spark.host_id === actorId;
    if (!isHost && !(await isAdminOf(deps, sparkId, actorId))) throw new AppError(403, 'forbidden', 'Only the host or an admin can do this');
    if (userId === spark.host_id) throw new AppError(422, 'host_cannot_leave', 'The host cannot be removed');
    if (!isHost && (await isAdminOf(deps, sparkId, userId))) throw new AppError(403, 'admins_cannot_remove_admins', 'Only the host can remove an admin');
    const was = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2 FOR UPDATE', [sparkId, userId])).rows[0]?.status;
    const res = await c.query(
      `UPDATE joins SET status = 'removed', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested','waitlisted')`,
      [sparkId, userId],
    );
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Member not found');
    await c.query('DELETE FROM spark_admins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId]);
    notify({ userId, type: 'removed_from_spark', sparkId });
    if (was === 'joined') await promoteWaitlist(c, notify, sparkId, spark.title);
  });
}

/** Host marks a joined member as a no-show. Only after the Spark has ended, and only for people who never checked in. */
/** The host marks a joined member as having come. Works during the Spark, from when check-in opens. Clears a no-show mark. */
export async function markCame(deps: Deps, hostId: string, sparkId: string, userId: string, now = new Date()): Promise<void> {
  await tx(deps.db, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (spark.status !== 'active') throw new AppError(410, 'spark_closed', 'This Spark is cancelled or has ended');
    const start = new Date(spark.starts_at).getTime();
    if (now.getTime() < start - CHECK_IN_LEAD_MS || now.getTime() > new Date(spark.ends_at).getTime()) {
      throw new AppError(422, 'checkin_closed', 'You can mark people as here from 30 minutes before the start until the Spark ends');
    }
    const res = await c.query(
      `UPDATE joins SET checked_in_at = COALESCE(checked_in_at, now()), no_show_at = NULL, updated_at = now()
       WHERE spark_id = $1 AND user_id = $2 AND status = 'joined' AND user_id <> $3`,
      [sparkId, userId, hostId],
    );
    if (res.rowCount === 0) throw new AppError(422, 'not_a_member', 'Only joined members can be marked as here');
  });
}

export async function markNoShow(deps: Deps, hostId: string, sparkId: string, userId: string, now = new Date()): Promise<void> {
  await tx(deps.db, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (new Date(spark.ends_at).getTime() > now.getTime()) {
      throw new AppError(422, 'spark_not_ended', 'You can mark no-shows after the Spark ends');
    }
    const res = await c.query(
      `UPDATE joins SET no_show_at = now(), updated_at = now()
       WHERE spark_id = $1 AND user_id = $2 AND status = 'joined' AND checked_in_at IS NULL AND user_id <> $3`,
      [sparkId, userId, hostId],
    );
    if (res.rowCount === 0) throw new AppError(422, 'not_a_no_show', 'Only members who did not check in can be marked');
  });
}

/** Only the host makes or removes admins. Admins must be joined members, and the host is never an admin. */
export async function setAdmin(deps: Deps, hostId: string, sparkId: string, userId: string, on: boolean): Promise<void> {
  await tx(deps.db, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can change admins');
    if (userId === hostId) throw new AppError(422, 'host_is_not_admin', 'The host is already the owner');
    if (on) {
      const member = await c.query(`SELECT 1 FROM joins WHERE spark_id = $1 AND user_id = $2 AND status = 'joined'`, [sparkId, userId]);
      if ((member.rowCount ?? 0) === 0) throw new AppError(422, 'not_a_member', 'Only joined members can be made admins');
      await c.query('INSERT INTO spark_admins (spark_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [sparkId, userId]);
    } else {
      await c.query('DELETE FROM spark_admins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId]);
    }
  });
}
