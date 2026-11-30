import { AppError } from '../../errors';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../../config';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { isAllowedPushEndpoint, titleFor, type NotificationType } from './service';

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .refine(isAllowedPushEndpoint, 'Push endpoint is not from a supported push service'),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

export function registerNotificationRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/notifications', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT n.id, n.type, n.spark_id, n.read_at, n.created_at, s.title AS spark_title
       FROM notifications n LEFT JOIN sparks s ON s.id = n.spark_id
       WHERE n.user_id = $1 AND n.hidden_at IS NULL ORDER BY n.created_at DESC LIMIT 100`,
      [req.userId],
    );
    const items = rows.map((r) => ({
      id: r.id,
      type: r.type as NotificationType,
      title: titleFor(r.type, r.spark_title ?? undefined),
      sparkId: r.spark_id,
      read: r.read_at !== null,
      createdAt: r.created_at,
    }));
    return { items, unread: items.filter((i) => !i.read).length };
  });

  app.delete('/notifications/:id', { preHandler: requireAuth }, async (req) => {
    const res = await deps.db.query('UPDATE notifications SET hidden_at = now() WHERE id = $1 AND user_id = $2 AND hidden_at IS NULL', [(req.params as { id: string }).id, req.userId]);
    if ((res.rowCount ?? 0) === 0) throw new AppError(404, 'not_found', 'Notification not found');
    return { ok: true };
  });
  app.post('/notifications/:id/read', { preHandler: requireAuth }, async (req) => {
    const res = await deps.db.query(
      'UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL AND hidden_at IS NULL',
      [(req.params as { id: string }).id, req.userId],
    );
    if ((res.rowCount ?? 0) === 0) throw new AppError(404, 'not_found', 'Notification not found or already read');
    return { ok: true };
  });
  app.post('/notifications/read', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [
      req.userId,
    ]);
    return { ok: true };
  });

  app.post('/push/subscribe', { preHandler: requireAuth }, async (req) => {
    const { endpoint, keys } = subscribeSchema.parse(req.body);
    await deps.db.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [req.userId, endpoint, keys.p256dh, keys.auth],
    );
    await deps.db.query(
      `DELETE FROM push_subscriptions WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 10)`,
      [req.userId],
    );
    return { ok: true };
  });

  app.get('/push/public-key', async () => ({ key: config.vapidPublicKey }));

  // The phone app's native push token. Only tokens in Expo's format are accepted.
  const deviceSchema = z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[^\]]{1,180}\]$/) });
  app.post('/push/device', { preHandler: requireAuth }, async (req) => {
    const { token } = deviceSchema.parse(req.body);
    await deps.db.query(
      `INSERT INTO device_tokens (token, user_id) VALUES ($1, $2)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id`,
      [token, req.userId],
    );
    return { ok: true };
  });
  app.delete('/push/device', { preHandler: requireAuth }, async (req) => {
    const { token } = deviceSchema.parse(req.body);
    await deps.db.query('DELETE FROM device_tokens WHERE token = $1 AND user_id = $2', [token, req.userId]);
    return { ok: true };
  });
}
