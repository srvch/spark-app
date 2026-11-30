import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { requireAuth, userIdFromToken } from '../../lib/auth';
import { access, chatChannel, hideMessage, listMembers, listMessages, markRead, messageSchema, postMessage, REACTIONS } from './service';

const listSchema = z.object({
  after: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const AUTH_TIMEOUT_MS = 5_000;
const CHANNEL_PREFIX = 'chat:live:';

export function registerChatRoutes(app: FastifyInstance, deps: Deps): void {
  // One subscriber connection per server process, shared by every open chat socket.
  let sub: Redis | null = null;
  const listeners = new Map<string, Set<(payload: string) => void>>();

  function subscribe(sparkId: string, fn: (payload: string) => void): () => void {
    if (!sub) {
      sub = deps.redis.duplicate();
      sub.on('message', (channel: string, payload: string) => {
        listeners.get(channel.slice(CHANNEL_PREFIX.length))?.forEach((f) => f(payload));
      });
    }
    let set = listeners.get(sparkId);
    if (!set) {
      set = new Set();
      listeners.set(sparkId, set);
      void sub.subscribe(chatChannel(sparkId));
    }
    set.add(fn);
    const mine = set;
    return () => {
      mine.delete(fn);
      if (mine.size === 0 && listeners.get(sparkId) === mine) {
        listeners.delete(sparkId);
        void sub?.unsubscribe(chatChannel(sparkId));
      }
    };
  }

  app.addHook('onClose', async () => {
    await sub?.quit();
    sub = null;
  });

  app.get('/sparks/:id/messages', { preHandler: requireAuth }, async (req) => {
    const q = listSchema.parse(req.query);
    return listMessages(deps, req.userId, (req.params as { id: string }).id, q);
  });

  app.post('/sparks/:id/messages', { preHandler: requireAuth }, async (req, reply) => {
    const { body } = messageSchema.parse(req.body);
    const message = await postMessage(deps, req.userId, (req.params as { id: string }).id, body);
    return reply.status(201).send(message);
  });

  // The host's broadcast to everyone in the Spark: shown highlighted in chat and pushed to each member.
  // The viewer has read the chat up to this message. Sent by the app as the chat is on screen.
  app.post('/sparks/:id/messages/read', { preHandler: requireAuth }, async (req) => {
    const { seq } = z.object({ seq: z.number().int().min(0).max(1e12) }).parse(req.body);
    await markRead(deps, req.userId, (req.params as { id: string }).id, seq);
    return { ok: true };
  });
  app.post('/sparks/:id/announce', { preHandler: requireAuth }, async (req, reply) => {
    const { body } = messageSchema.parse(req.body);
    const message = await postMessage(deps, req.userId, (req.params as { id: string }).id, body, { announcement: true });
    return reply.status(201).send(message);
  });

  // Live chat. The client opens the socket, then sends {type:'auth', token} as its first frame.
  // Events: {type:'ready'}, {type:'message', message}, {type:'hidden', id}. The client sends {type:'ping'} now and then.
  app.get('/sparks/:id/chat/ws', { websocket: true }, (connection, req) => {
    const socket = connection.socket;
    const sparkId = (req.params as { id: string }).id;
    let unsubscribe: (() => void) | null = null;
    let authed = false;

    const authTimer = setTimeout(() => {
      if (!authed) socket.close(4001, 'auth timeout');
    }, AUTH_TIMEOUT_MS);

    socket.on('message', async (raw: Buffer) => {
      let frame: { type?: unknown; token?: unknown };
      try {
        frame = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!authed) {
        const userId = typeof frame.token === 'string' && frame.type === 'auth' ? userIdFromToken(frame.token) : null;
        if (!userId) return socket.close(4001, 'unauthenticated');
        try {
          await access(deps, userId, sparkId);
        } catch {
          return socket.close(4003, 'not_member');
        }
        authed = true;
        clearTimeout(authTimer);
        unsubscribe = subscribe(sparkId, (payload) => {
          if (socket.readyState === socket.OPEN) socket.send(payload);
        });
        socket.send(JSON.stringify({ type: 'ready' }));
        return;
      }
      if (frame.type === 'ping') socket.send(JSON.stringify({ type: 'pong' }));
    });

    socket.on('close', () => {
      clearTimeout(authTimer);
      unsubscribe?.();
    });
  });

  app.get('/sparks/:id/chat/members', { preHandler: requireAuth }, async (req) =>
    listMembers(deps, req.userId, (req.params as { id: string }).id),
  );

  // A quick reaction on a message. One per person: choosing another replaces it, and choosing the same one removes it.
  const reactSchema = z.object({ emoji: z.enum(REACTIONS) });
  app.post('/sparks/:id/messages/:msgId/react', { preHandler: requireAuth }, async (req) => {
    const p = req.params as { id: string; msgId: string };
    const { emoji } = reactSchema.parse(req.body);
    await access(deps, req.userId, p.id);
    const { rows } = await deps.db.query('SELECT emoji FROM message_reactions WHERE message_id = $1 AND user_id = $2', [p.msgId, req.userId]);
    // Everyone in the chat is told at once, so reactions show without a refresh.
    const announce = (mine: string | null) =>
      deps.redis.publish(chatChannel(p.id), JSON.stringify({ type: 'reaction', messageId: p.msgId, userId: req.userId, emoji: mine }));
    if (rows[0]?.emoji === emoji) {
      await deps.db.query('DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2', [p.msgId, req.userId]);
      await announce(null);
      return { mine: null };
    }
    await deps.db.query(
      `INSERT INTO message_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3)
       ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = now()`,
      [p.msgId, req.userId, emoji],
    );
    await announce(emoji);
    return { mine: emoji };
  });

  app.post('/sparks/:id/messages/:msgId/hide', { preHandler: requireAuth }, async (req) => {
    const p = req.params as { id: string; msgId: string };
    await hideMessage(deps, req.userId, p.id, p.msgId);
    return { ok: true };
  });
}
