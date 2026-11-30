import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { pickFromTop, scoreSpark, type Candidate } from './score';

const RADIUS_M = 5000;
const MAX_RESHUFFLES = 1;

/** Today's date in India, as YYYY-MM-DD. The daily limit resets at midnight there. */
const todayIst = (now = new Date()): string => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export function registerMysteryRoutes(app: FastifyInstance, deps: Deps): void {
  const bodySchema = z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    reshuffle: z.boolean().default(false),
  });

  // Whether the surprise has been used today. Browse hides its card once it has.
  app.get('/me/mystery/today', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT spark_id FROM mystery_daily WHERE user_id = $1 AND day = $2', [req.userId, todayIst()]);
    return { used: rows.length > 0 && rows[0].spark_id !== null };
  });

  // A surprise Spark for today. The first call picks one; a reshuffle replaces it, once a day.
  app.post('/me/mystery', { preHandler: requireAuth }, async (req) => {
    const p = bodySchema.parse(req.body);
    const day = todayIst();
    const { rows: me } = await deps.db.query('SELECT interests, free_slots FROM users WHERE id = $1', [req.userId]);
    const interests: string[] = me[0]?.interests ?? [];
    const freeSlots = new Set<string>(me[0]?.free_slots ?? []);

    const { rows: today } = await deps.db.query(
      `SELECT spark_id, shuffles_used FROM mystery_daily WHERE user_id = $1 AND day = $2`,
      [req.userId, day],
    );
    const current = today[0];
    if (p.reshuffle) {
      if (!current) throw new AppError(422, 'nothing_to_shuffle', 'Pick a surprise first');
      if (current.shuffles_used >= MAX_RESHUFFLES) throw new AppError(429, 'no_reshuffles', 'You have used your reshuffle for today');
    }
    const shufflesUsed = (current?.shuffles_used ?? 0) + (p.reshuffle ? 1 : 0);

    const { rows } = await deps.db.query(
      `SELECT s.id, s.category, s.starts_at, s.capacity,
         ST_Distance(s.fuzzed_point, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography)::int AS distance_m,
         (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined,
         (SELECT round(avg(rv.rating), 1)::float FROM reviews rv JOIN sparks sp ON sp.id = rv.spark_id WHERE sp.host_id = s.host_id) AS host_rating,
         (SELECT count(*)::int FROM joins j JOIN sparks p ON p.id = j.spark_id
            WHERE j.user_id = $1 AND j.status = 'joined' AND p.category = s.category) AS past_in_category,
         lower(to_char(s.starts_at AT TIME ZONE 'Asia/Kolkata', 'Dy')) || '-' ||
           CASE WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 6 AND 11 THEN 'morning'
                WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 12 AND 16 THEN 'afternoon'
                WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 17 AND 23 THEN 'evening'
                ELSE 'late' END AS slot
       FROM sparks s
       WHERE s.status = 'active' AND s.audience = 'everyone'
         AND s.starts_at BETWEEN now() + interval '2 hours' AND now() + interval '24 hours'
         AND s.host_id <> $1
         AND ST_DWithin(s.fuzzed_point, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, $4)
         AND NOT EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = s.id AND j.user_id = $1)
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = s.host_id) OR (b.blocker_id = s.host_id AND b.blocked_id = $1))
         AND s.id IS DISTINCT FROM $5::uuid`,
      [req.userId, p.lat, p.lng, RADIUS_M, p.reshuffle ? current.spark_id : null],
    );

    const now = new Date();
    const scored = rows
      .filter((r) => r.capacity - r.joined > 0)
      .map((r) => {
        const c: Candidate = {
          id: r.id,
          category: r.category,
          startsAt: new Date(r.starts_at),
          spotsLeft: Math.max(0, r.capacity - r.joined),
          distanceM: r.distance_m,
          hostRating: r.host_rating,
          pastInCategory: r.past_in_category,
          inFreeSlot: freeSlots.has(r.slot),
        };
        return { ...scoreSpark(c, now, interests), id: r.id, category: r.category, startsAt: c.startsAt, spotsLeft: c.spotsLeft, distanceM: c.distanceM, hostRating: c.hostRating };
      });
    const chosen = pickFromTop(scored);

    await deps.db.query(
      `INSERT INTO mystery_daily (user_id, day, spark_id, shuffles_used) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, day) DO UPDATE SET spark_id = EXCLUDED.spark_id, shuffles_used = EXCLUDED.shuffles_used`,
      [req.userId, day, chosen?.id ?? null, shufflesUsed],
    );

    const shufflesLeft = MAX_RESHUFFLES - shufflesUsed;
    if (!chosen) return { spark: null, shufflesLeft };
    const { rows: detail } = await deps.db.query('SELECT title, area_label, ends_at FROM sparks WHERE id = $1', [chosen.id]);
    return {
      spark: {
        id: chosen.id,
        title: detail[0].title,
        category: chosen.category,
        areaLabel: detail[0].area_label,
        startsAt: chosen.startsAt.toISOString(),
        endsAt: new Date(detail[0].ends_at).toISOString(),
        spotsLeft: chosen.spotsLeft,
        distanceM: chosen.distanceM,
        hostRating: chosen.hostRating,
        reasons: chosen.reasons.map((r) => r.text),
      },
      shufflesLeft,
    };
  });
}
