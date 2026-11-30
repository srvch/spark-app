import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';

/** The recap after a Spark: who came, how long it lasted, and kudos. Only people who came can see it. */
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
    return {
      title: s[0].title,
      minutes: s[0].duration_min,
      cameCount: people.length + 1,
      yourSparksThisMonth: streak[0].n,
      people: people.map((p) => ({ userId: p.user_id, displayName: p.display_name, kudos: p.kudos, mine: p.mine, touch: p.touch })),
    };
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
    await deps.db.query('INSERT INTO kudos (spark_id, from_id, to_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [sparkId, req.userId, userId]);
    return { kudos: true };
  });
  app.delete('/sparks/:id/kudos', { preHandler: requireAuth }, async (req) => {
    const { userId } = kudoSchema.parse(req.body);
    await deps.db.query('DELETE FROM kudos WHERE spark_id = $1 AND from_id = $2 AND to_id = $3', [(req.params as { id: string }).id, req.userId, userId]);
    return { kudos: false };
  });
}
