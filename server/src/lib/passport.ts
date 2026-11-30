import type { Deps } from '../deps';
import { AppError } from '../errors';
import { planFor } from './plans';

/** Free accounts can browse Sparks within this distance of their home area. Host Pro removes the limit. */
export const FREE_BROWSE_RADIUS_M = 30_000;

/** Straight-line distance in metres between two points on Earth. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Passport. The first time an account looks at Sparks, that place becomes its home area.
 * After that, a free account can only browse near home; going further needs Host Pro.
 */
export async function checkPassport(deps: Deps, userId: string, at: { lat: number; lng: number }, now = new Date()): Promise<void> {
  const { rows } = await deps.db.query('SELECT plan, plan_until, home_lat, home_lng FROM users WHERE id = $1', [userId]);
  const u = rows[0];
  if (!u) return;
  if (u.home_lat === null || u.home_lng === null) {
    await deps.db.query('UPDATE users SET home_lat = $2, home_lng = $3 WHERE id = $1 AND home_lat IS NULL', [userId, at.lat, at.lng]);
    return;
  }
  if (planFor(u, now) === 'pro') return;
  const distance = metresBetween({ lat: u.home_lat, lng: u.home_lng }, at);
  if (distance > FREE_BROWSE_RADIUS_M) {
    throw new AppError(403, 'pro_required', 'Browsing another city is part of Host Pro');
  }
}
