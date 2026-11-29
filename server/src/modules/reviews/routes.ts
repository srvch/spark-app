import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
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
      `INSERT INTO reviews (spark_id, reviewer_id, rating, comment) VALUES ($1, $2, $3, $4)
       ON CONFLICT (spark_id, reviewer_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = now()`,
      [id, req.userId, r.rating, r.comment],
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
    };
  });
}
