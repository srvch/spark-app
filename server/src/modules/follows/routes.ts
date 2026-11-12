import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { assertNotSuspended } from '../../lib/suspension';
import type { Deps } from '../../deps';
import { CATEGORIES } from '../sparks/schema';
import { MAX_FOLLOWS } from './service';

const followSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('host'), target: z.string().uuid() }),
  z.object({
    kind: z.literal('category'),
    target: z.enum(CATEGORIES),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusKm: z.number().int().min(1).max(50),
    areaLabel: z.string().trim().max(80).optional(),
  }),
]);

export function registerFollowRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/follows', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT f.kind, f.target, f.radius_km, f.label, u.display_name
       FROM follows f LEFT JOIN users u ON f.kind = 'host' AND u.id::text = f.target
       WHERE f.user_id = $1 ORDER BY f.created_at DESC`,
      [req.userId],
    );
    return rows.map((r) => ({
      kind: r.kind,
      target: r.target,
      radiusKm: r.radius_km,
      label: r.kind === 'host' ? r.display_name : r.label,
    }));
  });

  app.post('/follows', { preHandler: requireAuth }, async (req) => {
    const f = followSchema.parse(req.body);
    const me = (await deps.db.query('SELECT is_guest FROM users WHERE id = $1', [req.userId])).rows[0];
    if (!me || me.is_guest) throw new AppError(403, 'guest_not_allowed', 'Sign in with your phone to follow');
    await assertNotSuspended(deps.db, req.userId);

    if (f.kind === 'host') {
      if (f.target === req.userId) throw new AppError(422, 'invalid_follow', 'You cannot follow yourself');
      const found = await deps.db.query(
        `SELECT 1 FROM users u WHERE u.id = $1
           AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2 AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $2))`,
        [f.target, req.userId],
      );
      if (found.rowCount === 0) throw new AppError(404, 'not_found', 'Person not found');
    }

    const has = await deps.db.query('SELECT 1 FROM follows WHERE user_id = $1 AND kind = $2 AND target = $3', [req.userId, f.kind, f.target]);
    if (has.rowCount === 0) {
      const n = (await deps.db.query('SELECT count(*)::int AS n FROM follows WHERE user_id = $1', [req.userId])).rows[0].n;
      if (n >= MAX_FOLLOWS) throw new AppError(409, 'follow_limit', `You can follow up to ${MAX_FOLLOWS} hosts and categories`);
    }
    if (f.kind === 'host') {
      await deps.db.query(
        `INSERT INTO follows (user_id, kind, target) VALUES ($1, 'host', $2) ON CONFLICT DO NOTHING`,
        [req.userId, f.target],
      );
    } else {
      await deps.db.query(
        `INSERT INTO follows (user_id, kind, target, lat, lng, radius_km, label) VALUES ($1, 'category', $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, kind, target) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, radius_km = EXCLUDED.radius_km, label = EXCLUDED.label`,
        [req.userId, f.target, f.lat, f.lng, f.radiusKm, f.areaLabel ?? null],
      );
    }
    return { ok: true };
  });

  app.delete('/follows/:kind/:target', { preHandler: requireAuth }, async (req) => {
    const p = req.params as { kind: string; target: string };
    await deps.db.query('DELETE FROM follows WHERE user_id = $1 AND kind = $2 AND target = $3', [req.userId, p.kind, p.target]);
    return { ok: true };
  });
}
