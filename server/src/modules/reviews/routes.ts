import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { config } from '../../config';

/** What went wrong, picked by the reviewer. Private: only the host and admins see the counts. */
export const ISSUE_TAGS = ['venue', 'timing', 'host', 'people', 'safety', 'other'] as const;

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
  issues: z
    .array(z.enum(ISSUE_TAGS))
    .max(ISSUE_TAGS.length)
    .default([])
    .transform((tags) => [...new Set(tags)]),
});

export function registerReviewRoutes(app: FastifyInstance, deps: Deps): void {
  // Members review a Spark once it has ended. Only people who were joined can review.
  app.post('/sparks/:id/review', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const r = reviewSchema.parse(req.body);
    const { rows } = await deps.db.query(
      `SELECT s.ends_at, s.status, (j.status = 'joined' OR s.host_id = $2) AS member
       FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id AND j.user_id = $2
       WHERE s.id = $1`,
      [id, req.userId],
    );
    const row = rows[0];
    if (!row) throw new AppError(404, 'not_found', 'Spark not found');
    if (!row.member) throw new AppError(403, 'not_member', 'Only people who joined can review this Spark');
    if (new Date(row.ends_at).getTime() > Date.now()) throw new AppError(422, 'not_ended', 'You can review once the Spark has ended');
    await deps.db.query(
      `INSERT INTO reviews (spark_id, reviewer_id, rating, comment, issues) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (spark_id, reviewer_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, issues = EXCLUDED.issues, created_at = now()`,
      [id, req.userId, r.rating, r.comment, r.issues],
    );
    return { ok: true };
  });

  // Reviews for a Spark: the average, the count, and the comments. Members only.
  app.get('/sparks/:id/reviews', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const member = await deps.db.query(
      `SELECT 1 FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id AND j.user_id = $2
       WHERE s.id = $1 AND (j.status = 'joined' OR s.host_id = $2)`,
      [id, req.userId],
    );
    if (member.rowCount === 0) throw new AppError(403, 'not_member', 'Only people in this Spark can see its reviews');
    const { rows } = await deps.db.query(
      `SELECT rv.rating, rv.comment, rv.created_at, u.display_name, (rv.reviewer_id = $2) AS mine
       FROM reviews rv JOIN users u ON u.id = rv.reviewer_id
       WHERE rv.spark_id = $1 ORDER BY rv.created_at DESC LIMIT 50`,
      [id, req.userId],
    );
    const avg = rows.length ? rows.reduce((a, r) => a + r.rating, 0) / rows.length : null;
    return {
      average: avg === null ? null : Math.round(avg * 10) / 10,
      count: rows.length,
      reviews: rows.map((r) => ({ rating: r.rating, comment: r.comment, createdAt: new Date(r.created_at).toISOString(), displayName: r.display_name, mine: r.mine })),
      feedback: await privateFeedback(deps, id, req.userId),
    };
  });
}

/**
 * Issue tags for a Spark, counted. Only the host of the Spark and admins get them; everyone else gets null.
 * Counts only, never who said what.
 */
async function privateFeedback(deps: Deps, sparkId: string, viewerId: string): Promise<{ total: number; tags: Record<string, number> } | null> {
  const { rows: spark } = await deps.db.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
  if (!spark[0]) return null;
  const { rows: me } = await deps.db.query('SELECT phone FROM users WHERE id = $1', [viewerId]);
  const isAdmin = !!me[0] && config.adminPhones.includes(me[0].phone);
  if (spark[0].host_id !== viewerId && !isAdmin) return null;
  const { rows } = await deps.db.query(
    `SELECT tag, count(*)::int AS n FROM (SELECT unnest(issues) AS tag FROM reviews WHERE spark_id = $1) t GROUP BY tag`,
    [sparkId],
  );
  const tags: Record<string, number> = Object.fromEntries(ISSUE_TAGS.map((t) => [t, 0]));
  for (const r of rows) tags[r.tag] = r.n;
  const total = (await deps.db.query('SELECT count(*)::int AS n FROM reviews WHERE spark_id = $1 AND cardinality(issues) > 0', [sparkId])).rows[0].n;
  return { total, tags };
}
