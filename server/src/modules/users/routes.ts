import { ageBand } from '../../lib/profile';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { badgesFor } from '../../lib/badges';
import { PROMPT_LABELS, type PromptKey } from '../../lib/prompts';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { SUMMARY_COLS, toDetailBase } from '../sparks/service';

const idSchema = z.object({ id: z.string().uuid() });

export function registerUserRoutes(app: FastifyInstance, deps: Deps): void {
  // Public profile: what helps someone decide whether to trust a host. Never includes the phone number.
  app.get('/users/:id', { preHandler: requireAuth }, async (req) => {
    const parsed = idSchema.safeParse(req.params);
    if (!parsed.success) throw new AppError(404, 'not_found', 'Person not found');
    const { id } = parsed.data;
    const viewer = req.userId;

    const { rows } = await deps.db.query(
      `SELECT u.id, u.display_name, u.bio, u.created_at, u.prompts, u.avatar IS NOT NULL AS has_photo, to_char(u.date_of_birth, 'YYYY-MM-DD') AS dob,
         (SELECT round(avg(rv.rating), 1)::float FROM reviews rv JOIN sparks sp ON sp.id = rv.spark_id WHERE sp.host_id = u.id) AS host_rating,
         (SELECT count(*)::int FROM reviews rv JOIN sparks sp ON sp.id = rv.spark_id WHERE sp.host_id = u.id) AS host_rating_count, (u.phone IS NOT NULL AND NOT u.is_guest) AS verified,
         (SELECT count(*)::int FROM sparks s WHERE s.host_id = u.id AND s.status = 'active' AND s.ends_at <= now()) AS hosted,
         (SELECT count(*)::int FROM joins j JOIN sparks s ON s.id = j.spark_id
            WHERE j.user_id = u.id AND j.status = 'joined' AND j.no_show_at IS NULL AND s.status = 'active' AND s.ends_at <= now()) AS attended,
         (SELECT count(*)::int FROM joins j JOIN sparks s ON s.id = j.spark_id
            WHERE j.user_id = u.id AND j.no_show_at IS NOT NULL AND s.ends_at <= now()) AS no_shows,
         (SELECT count(*)::int FROM follows f WHERE f.kind = 'host' AND f.target = u.id::text) AS followers,
         EXISTS (SELECT 1 FROM follows f WHERE f.kind = 'host' AND f.target = u.id::text AND f.user_id = $2) AS i_follow
       FROM users u
       WHERE u.id = $1
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $2))`,
      [id, viewer],
    );
    const u = rows[0];
    if (!u) throw new AppError(404, 'not_found', 'Person not found');

    const upcoming = await deps.db.query(
      `SELECT ${SUMMARY_COLS} FROM sparks s
       WHERE s.host_id = $1 AND s.status = 'active' AND s.ends_at > now()
       ORDER BY s.starts_at ASC LIMIT 20`,
      [id],
    );
    return {
      id: u.id,
      displayName: u.display_name,
      bio: u.bio,
      ageBand: ageBand(u.dob),
      verified: u.verified,
      trust: {
        phoneVerified: u.verified,
        hasPhoto: u.has_photo === true,
        adultConfirmed: u.dob !== null && ageBand(u.dob) !== null,
        hostRating: u.host_rating_count > 0 ? { average: u.host_rating, count: u.host_rating_count } : null,
      },
      joinedAt: new Date(u.created_at).toISOString(),
      hostedCount: u.hosted,
      attendedCount: u.attended,
      // Reliability: how many of the Sparks this person was expected at they actually came to.
      reliability: { attended: u.attended, noShows: u.no_shows },
      followerCount: u.followers,
      iFollow: u.i_follow,
      iBlocked: false,
      badges: badgesFor({ joined: u.attended, hosted: u.hosted, checkedIn: u.attended, noShows: u.no_shows }),
      prompts: (Array.isArray(u.prompts) ? u.prompts : []).map((p: { key: PromptKey; answer: string }) => ({
        key: p.key,
        label: PROMPT_LABELS[p.key] ?? p.key,
        answer: p.answer,
      })),
      upcoming: upcoming.rows.map(toDetailBase),
    };
  });
}
