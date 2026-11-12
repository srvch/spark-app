import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { assertNotSuspended } from '../../lib/suspension';
import { withNotifications } from '../notifications/service';

export const CHAT_CLOSES_AFTER_END_MS = 12 * 3_600_000;
const MESSAGES_PER_MINUTE = 15;
const PUSH_THROTTLE_S = 600;

export const messageSchema = z.object({ body: z.string().trim().min(1).max(500) });

export interface ChatState {
  open: boolean;
  closedReason: 'cancelled' | 'ended' | null;
}

export interface ChatMessage {
  id: string;
  seq: number;
  userId: string;
  displayName: string | null;
  body: string;
  hidden?: boolean;
  createdAt: string;
}

interface Access extends ChatState {
  title: string;
  hostId: string;
}

/** Throws unless the viewer is the host or a joined member. Returns the chat's open/closed state. */
async function access(deps: Deps, userId: string, sparkId: string, now = new Date()): Promise<Access> {
  const { rows } = await deps.db.query(
    `SELECT s.title, s.host_id, s.status, s.ends_at,
       (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $1) AS my_join
     FROM sparks s WHERE s.id = $2`,
    [userId, sparkId],
  );
  const r = rows[0];
  if (!r) throw new AppError(404, 'not_found', 'Spark not found');
  if (r.host_id !== userId && r.my_join !== 'joined') {
    throw new AppError(403, 'not_member', 'Only people in this Spark can use its chat');
  }
  let closedReason: ChatState['closedReason'] = null;
  if (r.status === 'cancelled') closedReason = 'cancelled';
  else if (now.getTime() > new Date(r.ends_at).getTime() + CHAT_CLOSES_AFTER_END_MS) closedReason = 'ended';
  return { title: r.title, hostId: r.host_id, open: closedReason === null, closedReason };
}

export async function listMessages(
  deps: Deps,
  userId: string,
  sparkId: string,
  q: { after?: number; limit: number },
): Promise<ChatState & { messages: ChatMessage[] }> {
  const a = await access(deps, userId, sparkId);
  const hideBlocked = `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = m.user_id) OR (b.blocker_id = m.user_id AND b.blocked_id = $1))`;
  const { rows } =
    q.after !== undefined
      ? await deps.db.query(
          `SELECT m.id, m.seq, m.user_id, u.display_name, m.body, m.hidden_at, m.created_at FROM messages m JOIN users u ON u.id = m.user_id
           WHERE m.spark_id = $2 AND m.seq > $3 AND ${hideBlocked} ORDER BY m.seq ASC LIMIT $4`,
          [userId, sparkId, q.after, q.limit],
        )
      : await deps.db.query(
          `SELECT * FROM (
             SELECT m.id, m.seq, m.user_id, u.display_name, m.body, m.hidden_at, m.created_at FROM messages m JOIN users u ON u.id = m.user_id
             WHERE m.spark_id = $2 AND ${hideBlocked} ORDER BY m.seq DESC LIMIT $3
           ) latest ORDER BY seq ASC`,
          [userId, sparkId, q.limit],
        );
  return {
    open: a.open,
    closedReason: a.closedReason,
    messages: rows.map((r) => ({
      id: r.id,
      seq: Number(r.seq),
      userId: r.user_id,
      displayName: r.display_name,
      body: r.hidden_at ? '' : r.body,
      ...(r.hidden_at ? { hidden: true } : {}),
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

export async function postMessage(deps: Deps, userId: string, sparkId: string, body: string): Promise<ChatMessage> {
  await assertNotSuspended(deps.db, userId);
  const a = await access(deps, userId, sparkId);
  if (!a.open) throw new AppError(409, 'chat_closed', a.closedReason === 'cancelled' ? 'This Spark was cancelled' : 'Chat has closed');

  const key = `chat:rl:${userId}`;
  const hit = await deps.redis.multi().incr(key).expire(key, 60, 'NX').exec();
  if (Number(hit?.[0]?.[1] ?? 0) > MESSAGES_PER_MINUTE) {
    throw new AppError(429, 'rate_limited', 'You are sending messages too fast. Wait a moment.');
  }

  const ins = await deps.db.query(
    `INSERT INTO messages (spark_id, user_id, body) VALUES ($1, $2, $3) RETURNING id, seq, created_at`,
    [sparkId, userId, body],
  );
  const name = (await deps.db.query('SELECT display_name FROM users WHERE id = $1', [userId])).rows[0]?.display_name ?? null;
  const message: ChatMessage = {
    id: ins.rows[0].id,
    seq: Number(ins.rows[0].seq),
    userId,
    displayName: name,
    body,
    createdAt: new Date(ins.rows[0].created_at).toISOString(),
  };

  // Tell the other members, at most once per Spark per person every 10 minutes, if they have chat alerts on.
  try {
    const { rows } = await deps.db.query(
      `SELECT u.id FROM users u
       WHERE u.id <> $1 AND u.notify_chat
         AND (u.id = $2 OR EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = $3 AND j.user_id = u.id AND j.status = 'joined'))
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1))`,
      [userId, a.hostId, sparkId],
    );
    const recipients: string[] = [];
    for (const r of rows) {
      const ok = await deps.redis.set(`chat:push:${sparkId}:${r.id}`, '1', 'EX', PUSH_THROTTLE_S, 'NX');
      if (ok === 'OK') recipients.push(r.id);
    }
    if (recipients.length > 0) {
      await withNotifications(deps, async (_c, notify) => {
        for (const id of recipients) notify({ userId: id, type: 'chat_message', sparkId, sparkTitle: a.title });
      });
    }
  } catch (err) {
    console.warn('chat notification failed', err); // the message is already saved; never fail the send over an alert
  }
  return message;
}
