import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { withNotifications } from '../notifications/service';

/** The host can add the group photo for a day after the Spark ends. */
export const RECAP_PHOTO_WINDOW_MS = 24 * 3_600_000;
/** Same size limit as a Spark cover picture. */
const MAX_RECAP_PHOTO_CHARS = 300_000;

/** The recap after a Spark: who came, how long it lasted, and kudos (the thank-yous). Only people who came can see it. */
export function registerRecapRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/sparks/:id/recap', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows: s } = await deps.db.query('SELECT title, duration_min, ends_at, host_id FROM sparks WHERE id = $1', [sparkId]);
    if (!s[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (new Date(s[0].ends_at).getTime() > Date.now()) throw new AppError(422, 'not_ended', 'The recap opens when the Spark ends');
    const { rows: me } = await deps.db.query(
      `SELECT (j.checked_in_at IS NOT NULL OR s.host_id = $2) AS came
       FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id AND j.user_id = $2 WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    if (!me[0]?.came) throw new AppError(403, 'not_attended', 'Only people who came can see the recap');

    const { rows: people } = await deps.db.query(
      `SELECT j.user_id, u.display_name,
         (SELECT count(*)::int FROM kudos k WHERE k.spark_id = j.spark_id AND k.to_id = j.user_id) AS kudos,
         EXISTS (SELECT 1 FROM kudos k WHERE k.spark_id = j.spark_id AND k.from_id = $2 AND k.to_id = j.user_id) AS mine,
         CASE WHEN EXISTS (SELECT 1 FROM keep_in_touch t WHERE t.spark_id = j.spark_id AND t.from_id = $2 AND t.to_id = j.user_id)
               AND EXISTS (SELECT 1 FROM keep_in_touch t WHERE t.spark_id = j.spark_id AND t.from_id = j.user_id AND t.to_id = $2) THEN 'connected'
              WHEN EXISTS (SELECT 1 FROM keep_in_touch t WHERE t.spark_id = j.spark_id AND t.from_id = $2 AND t.to_id = j.user_id) THEN 'pending'
              ELSE 'none' END AS touch
       FROM joins j JOIN users u ON u.id = j.user_id
       WHERE j.spark_id = $1 AND j.status = 'joined' AND j.checked_in_at IS NOT NULL AND j.user_id <> $2 AND j.user_id <> $3
       ORDER BY u.display_name NULLS LAST LIMIT 60`,
      [sparkId, req.userId, s[0].host_id],
    );
    const { rows: streak } = await deps.db.query(
      `SELECT count(*)::int AS n FROM joins j JOIN sparks sp ON sp.id = j.spark_id
       WHERE j.user_id = $1 AND j.checked_in_at IS NOT NULL AND sp.ends_at > now() - interval '30 days' AND sp.ends_at <= now()`,
      [req.userId],
    );
    const { rows: photo } = await deps.db.query('SELECT photo FROM spark_recap_photos WHERE spark_id = $1', [sparkId]);
    const isHost = s[0].host_id === req.userId;
    return {
      title: s[0].title,
      minutes: s[0].duration_min,
      cameCount: people.length + 1,
      yourSparksThisMonth: streak[0].n,
      people: people.map((p) => ({ userId: p.user_id, displayName: p.display_name, kudos: p.kudos, mine: p.mine, touch: p.touch })),
      photo: photo[0]?.photo ?? null,
      // Only the host can add the group photo, and only within a day of the Spark ending.
      canUploadPhoto: isHost && Date.now() < new Date(s[0].ends_at).getTime() + RECAP_PHOTO_WINDOW_MS,
    };
  });

  const photoSchema = z.object({ photo: z.string().max(MAX_RECAP_PHOTO_CHARS).regex(/^data:image\/(jpeg|png);base64,/) });
  app.put('/sparks/:id/recap/photo', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { photo } = photoSchema.parse(req.body);
    const { rows } = await deps.db.query('SELECT host_id, ends_at FROM sparks WHERE id = $1', [sparkId]);
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (rows[0].host_id !== req.userId) throw new AppError(403, 'not_host', 'Only the host can add the group photo');
    if (Date.now() > new Date(rows[0].ends_at).getTime() + RECAP_PHOTO_WINDOW_MS) {
      throw new AppError(403, 'photo_window_closed', 'The group photo can be added for a day after the Spark ends');
    }
    await deps.db.query(
      `INSERT INTO spark_recap_photos (spark_id, photo) VALUES ($1, $2)
       ON CONFLICT (spark_id) DO UPDATE SET photo = EXCLUDED.photo, uploaded_at = now()`,
      [sparkId, photo],
    );
    return { photo };
  });

  const kudoSchema = z.object({ userId: z.string().uuid() });
  app.post('/sparks/:id/kudos', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { userId } = kudoSchema.parse(req.body);
    if (userId === req.userId) throw new AppError(422, 'invalid_kudos', 'You cannot give kudos to yourself');
    const { rows } = await deps.db.query(
      `SELECT
         EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = $1 AND j.user_id = $2 AND j.checked_in_at IS NOT NULL) AS from_came,
         EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = $1 AND j.user_id = $3 AND j.checked_in_at IS NOT NULL) AS to_came`,
      [sparkId, req.userId, userId],
    );
    if (!rows[0].from_came) throw new AppError(403, 'not_attended', 'Only people who came can give kudos');
    if (!rows[0].to_came) throw new AppError(422, 'not_attended', 'Kudos go to people who came');
    // Kudos are the thank-you on the recap. Only a new one tells the person, so a repeat tap stays quiet.
    const { sparkTitle } = (await deps.db.query('SELECT title AS "sparkTitle" FROM sparks WHERE id = $1', [sparkId])).rows[0];
    await withNotifications(deps, async (c, notify) => {
      const ins = await c.query('INSERT INTO kudos (spark_id, from_id, to_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [sparkId, req.userId, userId]);
      if (ins.rowCount === 1) notify({ userId, type: 'thanks', sparkId, sparkTitle });
    });
    return { kudos: true };
  });
  app.delete('/sparks/:id/kudos', { preHandler: requireAuth }, async (req) => {
    const { userId } = kudoSchema.parse(req.body);
    await deps.db.query('DELETE FROM kudos WHERE spark_id = $1 AND from_id = $2 AND to_id = $3', [(req.params as { id: string }).id, req.userId, userId]);
    return { kudos: false };
  });
}
