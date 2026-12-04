import type { PoolClient } from 'pg';
import { tx } from '../../db';
import type { Deps } from '../../deps';
import { isQuietHour } from '../../lib/quietHours';

export type NotificationType =
  | 'join_requested'
  | 'member_joined'
  | 'request_accepted'
  | 'request_declined'
  | 'spark_edited'
  | 'spark_cancelled'
  | 'removed_from_spark'
  | 'chat_message'
  | 'reminder_60'
  | 'reminder_15'
  | 'followed_spark'
  | 'series_next'
  | 'waitlist_promoted'
  | 'spark_invite'
  | 'rate_spark'
  | 'reminder_day'
  | 'sos'
  | 'sos_resolved'
  | 'thanks';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  sparkId: string;
  /** Title of the Spark, for notification types whose text mentions it. */
  sparkTitle?: string;
}

const TITLES: Record<NotificationType, string> = {
  join_requested: 'Someone wants to join your Spark',
  member_joined: 'Someone joined your Spark',
  request_accepted: 'You are in! Your request was accepted',
  request_declined: 'Your request was declined',
  spark_edited: 'A Spark you joined was updated',
  spark_cancelled: 'A Spark you joined was cancelled',
  removed_from_spark: 'You were removed from a Spark',
  chat_message: 'New messages in a Spark',
  reminder_60: 'A Spark starts in 1 hour',
  reminder_15: 'A Spark starts in 15 minutes',
  reminder_day: 'A Spark you are going to starts tomorrow',
  followed_spark: 'A new Spark from someone you follow',
  series_next: 'Your regular Spark is on again',
  waitlist_promoted: 'A place opened up: you are in',
  spark_invite: 'A host invited you to a Spark',
  rate_spark: 'A Spark you went to has ended',
  sos: 'Someone at your Spark sent an SOS',
  sos_resolved: 'Someone at your Spark says they are safe',
  thanks: 'Someone said thanks for a Spark you went to',
};

/** Types whose text names the Spark ('Starts in 1 hour: Board games'). */
const TITLE_WITH_SPARK: Partial<Record<NotificationType, (sparkTitle: string) => string>> = {
  chat_message: (t) => `New messages in ${t}`,
  reminder_60: (t) => `Starts in 1 hour: ${t}`,
  reminder_15: (t) => `Starts in 15 minutes: ${t}`,
  reminder_day: (t) => `Tomorrow: ${t}`,
  followed_spark: (t) => `New Spark: ${t}`,
  series_next: (t) => `On again: ${t}`,
  waitlist_promoted: (t) => `You're in: ${t}`,
  spark_invite: (t) => `Invitation: ${t}`,
  rate_spark: (t) => `How was ${t}?`,
  sos: (t) => `SOS at ${t}`,
  sos_resolved: (t) => `Safe now at ${t}`,
};

/** Where tapping the push should land. Chat goes straight to the chat screen. */
export const urlFor = (type: NotificationType, sparkId: string): string =>
  type === 'chat_message' ? `/sparks/${sparkId}/chat` : `/sparks/${sparkId}`;

const PUSH_HOSTS = ['fcm.googleapis.com', 'push.apple.com', 'updates.push.services.mozilla.com', 'notify.windows.com'];

/** Only real browser push services over https: stops the server being used to POST to arbitrary internal URLs. */
export function isAllowedPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port !== '' && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The choices a person has made for pushes. Quiet hours apply on top. */
export interface PushPrefs {
  quiet_hours: boolean;
  timezone: string;
  notify_reminders: boolean;
  notify_chat: boolean;
  notify_follows: boolean;
  notify_spark_updates: boolean;
  notify_invites: boolean;
}
export const PREF_COLUMNS = 'quiet_hours, timezone, notify_reminders, notify_chat, notify_follows, notify_spark_updates, notify_invites';

/** Whether a person wants a push for this kind of notification. The Inbox always keeps every notification. */
export function wantsPush(p: PushPrefs, type: NotificationType): boolean {
  switch (type) {
    case 'sos':
    case 'sos_resolved':
      // Safety news is never switched off by a preference. Quiet hours still apply to the push itself.
      return true;
    case 'chat_message':
      return p.notify_chat;
    case 'reminder_60':
    case 'reminder_15':
    case 'reminder_day':
    case 'rate_spark':
      return p.notify_reminders;
    case 'followed_spark':
    case 'series_next':
      return p.notify_follows;
    case 'spark_invite':
      return p.notify_invites;
    default:
      // Join requests and answers, Spark changes and cancellations, removals and waitlist moves.
      return p.notify_spark_updates;
  }
}

export const titleFor = (type: NotificationType, sparkTitle?: string): string =>
  (sparkTitle && TITLE_WITH_SPARK[type]?.(sparkTitle)) || TITLES[type];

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

/** Native pushes for the phone app: one message per token, sent together. Tokens Expo rejects are removed. */
async function sendDevicePushes(deps: Deps, items: NotificationInput[]): Promise<void> {
  if (!deps.devicePush) return;
  const messages: { to: string; title: string; data: object }[] = [];
  for (const n of items) {
    const pref = (await deps.db.query(`SELECT ${PREF_COLUMNS} FROM users WHERE id = $1`, [n.userId])).rows[0];
    if (!pref || !wantsPush(pref, n.type)) continue;
    if (pref.quiet_hours && isQuietHour(new Date(), pref.timezone)) continue;
    const { rows } = await deps.db.query('SELECT token FROM device_tokens WHERE user_id = $1', [n.userId]);
    for (const r of rows) {
      messages.push({ to: r.token, title: titleFor(n.type, n.sparkTitle), data: { type: n.type, sparkId: n.sparkId, url: urlFor(n.type, n.sparkId) } });
    }
  }
  if (messages.length === 0) return;
  try {
    const dead = await withTimeout(deps.devicePush.send(messages), deps.pushTimeoutMs ?? DEFAULT_PUSH_TIMEOUT_MS);
    if (dead.length > 0) await deps.db.query('DELETE FROM device_tokens WHERE token = ANY($1::text[])', [dead]);
  } catch (err) {
    console.warn('device push failed', err);
  }
}

async function sendPushes(deps: Deps, items: NotificationInput[]): Promise<void> {
  await sendDevicePushes(deps, items);
  const timeoutMs = deps.pushTimeoutMs ?? DEFAULT_PUSH_TIMEOUT_MS;
  await Promise.allSettled(
    items.map(async (n) => {
      try {
        // Quiet hours: nothing is pushed at night. The notification still waits in the Inbox.
        const pref = (await deps.db.query(`SELECT ${PREF_COLUMNS} FROM users WHERE id = $1`, [n.userId])).rows[0];
        if (!pref || !wantsPush(pref, n.type)) return;
        if (pref.quiet_hours && isQuietHour(new Date(), pref.timezone)) return;
        const { rows } = await deps.db.query(
          'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
          [n.userId],
        );
        await Promise.allSettled(
          rows.map(async (sub) => {
            try {
              await withTimeout(
                deps.push.send(sub, { type: n.type, sparkId: n.sparkId, title: titleFor(n.type, n.sparkTitle), url: urlFor(n.type, n.sparkId) }),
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
    }),
  );
}
