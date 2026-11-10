import type { PoolClient } from 'pg';
import { tx } from '../../db';
import type { Deps } from '../../deps';

export type NotificationType =
  | 'join_requested'
  | 'member_joined'
  | 'request_accepted'
  | 'request_declined'
  | 'spark_edited'
  | 'spark_cancelled'
  | 'removed_from_spark';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  sparkId: string;
}

const TITLES: Record<NotificationType, string> = {
  join_requested: 'Someone wants to join your Spark',
  member_joined: 'Someone joined your Spark',
  request_accepted: 'You are in! Your request was accepted',
  request_declined: 'Your request was declined',
  spark_edited: 'A Spark you joined was updated',
  spark_cancelled: 'A Spark you joined was cancelled',
  removed_from_spark: 'You were removed from a Spark',
};

export const titleFor = (type: NotificationType): string => TITLES[type];

export async function withNotifications<T>(
  deps: Deps,
  fn: (c: PoolClient, notify: (n: NotificationInput) => void) => Promise<T>,
): Promise<T> {
  const pending: NotificationInput[] = [];
  const result = await tx(deps.db, async (c) => {
    const out = await fn(c, (n) => pending.push(n));
    for (const n of pending) {
      await c.query('INSERT INTO notifications (user_id, type, spark_id) VALUES ($1, $2, $3)', [
        n.userId,
        n.type,
        n.sparkId,
      ]);
    }
    return out;
  });
  await sendPushes(deps, pending);
  return result;
}

const DEFAULT_PUSH_TIMEOUT_MS = 5000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('push timed out')), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

async function sendPushes(deps: Deps, items: NotificationInput[]): Promise<void> {
  const timeoutMs = deps.pushTimeoutMs ?? DEFAULT_PUSH_TIMEOUT_MS;
  for (const n of items) {
    try {
      const { rows } = await deps.db.query(
        'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
        [n.userId],
      );
      await Promise.allSettled(
        rows.map(async (sub) => {
          try {
            await withTimeout(
              deps.push.send(sub, { type: n.type, sparkId: n.sparkId, title: titleFor(n.type) }),
              timeoutMs,
            );
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await deps.db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
            } else {
              console.warn('push failed', status ?? err);
            }
          }
        }),
      );
    } catch (err) {
      console.warn('push dispatch failed', err);
    }
  }
}
