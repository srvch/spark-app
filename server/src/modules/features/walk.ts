import { config } from '../../config';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';

/** Walking speed for the estimate used when the route service is not reachable: about 4.8 km an hour. */
const WALK_METRES_PER_SECOND = 4.8 * 1000 / 3600;
const ROUTE_TIMEOUT_MS = 4000;
const CACHE_SECONDS = 600;

const querySchema = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

/** Straight-line metres between two points. Used for the estimate. */
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * How long it takes to walk to a Spark from where the viewer is.
 * Members get the exact place; everyone else gets the approximate place, the same as on the Spark screen.
 * The route comes from a public routing service, which gets the two points. If it does not answer, a straight-line estimate is used.
 */
export function registerWalkRoute(app: FastifyInstance, deps: Deps): void {
  app.get('/sparks/:id/walk', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const from = querySchema.parse(req.query);
    const { rows } = await deps.db.query(
      `SELECT s.host_id, ST_Y(s.exact_point::geometry) AS exact_lat, ST_X(s.exact_point::geometry) AS exact_lng,
         ST_Y(s.fuzzed_point::geometry) AS fuzzed_lat, ST_X(s.fuzzed_point::geometry) AS fuzzed_lng,
         EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = s.id AND j.user_id = $2 AND j.status = 'joined') AS member
       FROM sparks s WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    const r = rows[0];
    if (!r) throw new AppError(404, 'not_found', 'Spark not found');
    const member = r.member === true || r.host_id === req.userId;
    const to = member ? { lat: r.exact_lat, lng: r.exact_lng } : { lat: r.fuzzed_lat, lng: r.fuzzed_lng };

    const key = `walk:${sparkId}:${from.lat.toFixed(3)}:${from.lng.toFixed(3)}:${member ? 'exact' : 'area'}`;
    const cached = await deps.redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached);

    let result: { minutes: number; distanceM: number; source: 'route' | 'estimate' };
    try {
      const res = await fetch(
        walkRouteUrl(from, to),
        { signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS) },
      );
      if (!res.ok) throw new Error(`route ${res.status}`);
      const body = (await res.json()) as { routes?: { distance: number }[] };
      const route = body.routes?.[0];
      if (!route) throw new Error('no route');
      // The public routing server only gives driving times, so its distance is used with walking speed.
      const distanceM = Math.round(route.distance);
      result = { minutes: Math.max(1, Math.round(distanceM / WALK_METRES_PER_SECOND / 60)), distanceM, source: 'route' };
    } catch {
      const distanceM = Math.round(metres(from, to));
      result = { minutes: Math.max(1, Math.round(distanceM / WALK_METRES_PER_SECOND / 60)), distanceM, source: 'estimate' };
    }
    await deps.redis.set(key, JSON.stringify(result), 'EX', CACHE_SECONDS).catch(() => undefined);
    return result;
  });
}

/** The OSRM route request for a walk. Set WALK_ROUTER_URL to use a walking routing server of your own. */
export function walkRouteUrl(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  base = config.walkRouterUrl,
  profile = config.walkRouterProfile,
): string {
  return `${base}/route/v1/${profile}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
}
