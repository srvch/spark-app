import type { PoolClient } from 'pg';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';
import { assertNotSuspended } from '../../lib/suspension';
import { withNotifications } from '../notifications/service';

const JOIN_GRACE_MS = 15 * 60_000;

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
): Promise<{ status: 'joined' | 'requested' }> {
  return withNotifications(deps, async (c, notify) => {
    await assertNotSuspended(c, userId);
    const spark = await lockSpark(c, sparkId);
    if (await isBlockedEitherWay(c, userId, spark.host_id)) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark.status !== 'active' || now.getTime() > new Date(spark.starts_at).getTime() + JOIN_GRACE_MS) {
      throw new AppError(410, 'join_closed', 'This Spark is no longer open to join');
    }

    const existing = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
    if (existing === 'joined' || existing === 'requested') return { status: existing };
    if (existing === 'removed' || existing === 'declined') {
      throw new AppError(403, 'join_forbidden', 'You cannot join this Spark');
    }

    if (spark.join_mode === 'approval') {
      await upsertJoin(c, sparkId, userId, 'requested');
      notify({ userId: spark.host_id, type: 'join_requested', sparkId });
      return { status: 'requested' as const };
    }

    if ((await joinedCount(c, sparkId)) >= spark.capacity) throw new AppError(409, 'spark_full', 'This Spark is full');
    await upsertJoin(c, sparkId, userId, 'joined');
    notify({ userId: spark.host_id, type: 'member_joined', sparkId });
    return { status: 'joined' as const };
  });
}

export async function leaveSpark(deps: Deps, userId: string, sparkId: string): Promise<void> {
  await withNotifications(deps, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id === userId) throw new AppError(422, 'host_cannot_leave', 'Hosts can cancel the Spark instead');
    await c.query(
      `UPDATE joins SET status = 'left', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested')`,
      [sparkId, userId],
    );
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

export async function removeMember(deps: Deps, hostId: string, sparkId: string, userId: string): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (userId === hostId) throw new AppError(422, 'host_cannot_leave', 'Hosts cannot remove themselves');
    const res = await c.query(
      `UPDATE joins SET status = 'removed', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested')`,
      [sparkId, userId],
    );
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Member not found');
    notify({ userId, type: 'removed_from_spark', sparkId });
  });
}
