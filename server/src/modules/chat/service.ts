import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { assertNotSuspended } from '../../lib/suspension';
import { withNotifications } from '../notifications/service';
import { isAdminOf } from '../sparks/service';

/** Redis channel that carries a Spark's live chat events to every server instance. */
export const chatChannel = (sparkId: string) => `chat:live:${sparkId}`;

export const CHAT_CLOSES_AFTER_END_MS = 12 * 3_600_000;
const MESSAGES_PER_MINUTE = 15;
const PUSH_THROTTLE_S = 600;

export const messageSchema = z.object({ body: z.string().trim().min(1).max(500) });

export interface ChatState {
  open: boolean;
  closedReason: 'cancelled' | 'ended' | null;
}

export const REACTIONS = ['❤️', '😂', '👍', '🔥', '😮', '🎉'] as const;

export interface ChatMessage {
  id: string;
  seq: number;
  /** Reactions on the message: how many of each, and which one the viewer chose. */
  reactions?: { counts: Record<string, number>; mine: string | null };
  userId: string;
  displayName: string | null;
  body: string;
  hidden?: boolean;
  announcement?: boolean;
  /** How many other people have read this message. */
  readCount?: number;
  createdAt: string;
}

interface Access extends ChatState {
  title: string;
  hostId: string;
}

/** Throws unless the viewer is the host or a joined member. Returns the chat's open/closed state. */
export async function access(deps: Deps, userId: string, sparkId: string, now = new Date()): Promise<Access> {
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

/** The read count of each message, as a column: how many other people are at or past it. */
const READS = `(SELECT count(*)::int FROM chat_reads cr WHERE cr.spark_id = m.spark_id AND cr.read_seq >= m.seq AND cr.user_id <> m.user_id) AS read_count`;

/** Records that the viewer has read the chat up to a message. Never goes backwards. */
export async function markRead(deps: Deps, userId: string, sparkId: string, seq: number): Promise<void> {
  await access(deps, userId, sparkId);
  await deps.db.query(
    `INSERT INTO chat_reads (spark_id, user_id, read_seq) VALUES ($1, $2, $3)
     ON CONFLICT (spark_id, user_id) DO UPDATE SET read_seq = GREATEST(chat_reads.read_seq, EXCLUDED.read_seq), updated_at = now()`,
    [sparkId, userId, seq],
  );
}

export async function listMessages(
  deps: Deps,
  userId: string,
  sparkId: string,
  q: { after?: number; limit: number },
): Promise<ChatState & { messages: ChatMessage[] }> {
  const a = await access(deps, userId, sparkId);
  const hideBlocked = `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = m.user_id) OR (b.blocker_id = m.user_id AND b.blocked_id = $1))`;
  // How many others have read this message: their read position is at or past it.
  const { rows } =
    q.after !== undefined
      ? await deps.db.query(
          `SELECT m.id, m.seq, m.user_id, u.display_name, m.body, m.hidden_at, m.announcement, m.created_at, ${READS} FROM messages m JOIN users u ON u.id = m.user_id
           WHERE m.spark_id = $2 AND m.seq > $3 AND ${hideBlocked} ORDER BY m.seq ASC LIMIT $4`,
          [userId, sparkId, q.after, q.limit],
        )
      : await deps.db.query(
          `SELECT * FROM (
             SELECT m.id, m.seq, m.user_id, u.display_name, m.body, m.hidden_at, m.announcement, m.created_at, ${READS} FROM messages m JOIN users u ON u.id = m.user_id
             WHERE m.spark_id = $2 AND ${hideBlocked} ORDER BY m.seq DESC LIMIT $3
           ) latest ORDER BY seq ASC`,
          [userId, sparkId, q.limit],
        );
  const ids = rows.map((r) => r.id);
  const reactionRows = ids.length
    ? (await deps.db.query('SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id = ANY($1::uuid[])', [ids])).rows
    : [];
  const reactionsFor = (id: string) => {
    const counts: Record<string, number> = {};
    let mine: string | null = null;
    for (const r of reactionRows) {
      if (r.message_id !== id) continue;
      counts[r.emoji] = (counts[r.emoji] ?? 0) + 1;
      if (r.user_id === userId) mine = r.emoji;
    }
    return { counts, mine };
  };
  return {
    open: a.open,
    closedReason: a.closedReason,
    messages: rows.map((r) => ({
      id: r.id,
      seq: Number(r.seq),
      reactions: reactionsFor(r.id),
      userId: r.user_id,
      displayName: r.display_name,
      body: r.hidden_at ? '' : r.body,
      ...(r.hidden_at ? { hidden: true } : {}),
      ...(r.announcement ? { announcement: true } : {}),
      readCount: Number(r.read_count),
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

export async function postMessage(
  deps: Deps,
  userId: string,
  sparkId: string,
  body: string,
  opts: { announcement?: boolean } = {},
): Promise<ChatMessage> {
  await assertNotSuspended(deps.db, userId);
  const a = await access(deps, userId, sparkId);
  if (!a.open) throw new AppError(409, 'chat_closed', a.closedReason === 'cancelled' ? 'This Spark was cancelled' : 'Chat has closed');
  if (opts.announcement && a.hostId !== userId) throw new AppError(403, 'forbidden', 'Only the host can message everyone');

  const key = `chat:rl:${userId}`;
  const hit = await deps.redis.multi().incr(key).expire(key, 60, 'NX').exec();
  if (Number(hit?.[0]?.[1] ?? 0) > MESSAGES_PER_MINUTE) {
    throw new AppError(429, 'rate_limited', 'You are sending messages too fast. Wait a moment.');
  }

  const ins = await deps.db.query(
    `INSERT INTO messages (spark_id, user_id, body, announcement) VALUES ($1, $2, $3, $4) RETURNING id, seq, created_at`,
    [sparkId, userId, body, opts.announcement === true],
  );
  const name = (await deps.db.query('SELECT display_name FROM users WHERE id = $1', [userId])).rows[0]?.display_name ?? null;
  const message: ChatMessage = {
    id: ins.rows[0].id,
    seq: Number(ins.rows[0].seq),
    userId,
    displayName: name,
    body,
    ...(opts.announcement ? { announcement: true } : {}),
    createdAt: new Date(ins.rows[0].created_at).toISOString(),
  };
  // Live subscribers (open chat screens) get it straight away; the push below is for everyone else.
  await deps.redis.publish(chatChannel(sparkId), JSON.stringify({ type: 'message', message }));

  // Tell the other members, at most once per Spark per person every 10 minutes, if they have chat alerts on.
  // Announcements are the host's broadcast, so they skip the throttle.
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
      if (opts.announcement) {
        recipients.push(r.id);
        continue;
      }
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

export interface ChatMember {
  userId: string;
  displayName: string | null;
  isHost: boolean;
  isAdmin: boolean;
  checkedIn: boolean;
  verified: boolean;
  isMe: boolean;
}

/** Who is in this Spark's chat: the host and the joined members. Never includes phone numbers; hides anyone blocked either way. */
export async function listMembers(deps: Deps, userId: string, sparkId: string): Promise<{ members: ChatMember[] }> {
  await access(deps, userId, sparkId);
  const { rows } = await deps.db.query(
    `SELECT u.id AS user_id, u.display_name, (u.id = s.host_id) AS is_host,
            EXISTS (SELECT 1 FROM spark_admins a WHERE a.spark_id = s.id AND a.user_id = u.id) AS is_admin,
            COALESCE((SELECT j.checked_in_at IS NOT NULL FROM joins j WHERE j.spark_id = s.id AND j.user_id = u.id), false) AS checked_in,
            (u.phone IS NOT NULL AND NOT u.is_guest) AS verified
     FROM sparks s
     JOIN users u ON u.id = s.host_id
        OR u.id IN (SELECT j.user_id FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined')
     WHERE s.id = $2
       AND (u.id = $1 OR NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1)))
     ORDER BY is_host DESC, u.display_name`,
    [userId, sparkId],
  );
  return {
    members: rows.map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      isHost: r.is_host,
      isAdmin: r.is_admin,
      checkedIn: r.checked_in === true,
      verified: r.verified,
      isMe: r.user_id === userId,
    })),
  };
}

/** The host or an admin hides a message. The text is kept in the database but shown as removed. */
export async function hideMessage(deps: Deps, actorId: string, sparkId: string, messageId: string): Promise<void> {
  const { rows } = await deps.db.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
  if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
  if (rows[0].host_id !== actorId && !(await isAdminOf(deps, sparkId, actorId))) {
    throw new AppError(403, 'forbidden', 'Only the host or an admin can remove messages');
  }
  const res = await deps.db.query('UPDATE messages SET hidden_at = now() WHERE id = $1 AND spark_id = $2 AND hidden_at IS NULL', [messageId, sparkId]);
  if ((res.rowCount ?? 0) === 0) throw new AppError(404, 'not_found', 'Message not found');
  await deps.redis.publish(chatChannel(sparkId), JSON.stringify({ type: 'hidden', id: messageId }));
}
