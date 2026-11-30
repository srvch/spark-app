import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { currentPlan } from '../../lib/plans';

/** A trip can be planned for up to this many days. */
export const MAX_TRIP_DAYS = 30;
const DAY_MS = 86_400_000;

const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-05');
export const tripSchema = z.object({
  label: z.string().trim().min(1).max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  from: dayString,
  until: dayString,
});

/** Whole days since 1970 for a YYYY-MM-DD string, so dates compare as plain numbers. */
function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/** Checks a trip's dates against today. Returns nothing when they are fine, throws AppError when not. */
export function assertTripDates(from: string, until: string, today: string): void {
  const start = dayNumber(from);
  const end = dayNumber(until);
  if (Number.isNaN(start) || Number.isNaN(end)) throw new AppError(400, 'trip_dates', 'Those dates are not valid');
  if (start < dayNumber(today)) throw new AppError(400, 'trip_in_past', 'A trip has to start today or later');
  if (end < start) throw new AppError(400, 'trip_dates', 'The trip has to end on or after its start day');
  if (end - start + 1 > MAX_TRIP_DAYS) throw new AppError(400, 'trip_too_long', `A trip can be up to ${MAX_TRIP_DAYS} days`);
}

const today = () => new Date().toISOString().slice(0, 10);

/** Travel mode, for Host Pro: plan one trip to another city, so Browse and Swipe can look there before you arrive. */
export function registerTravelRoutes(app: FastifyInstance, deps: Deps): void {
  // The current trip, or null. A trip whose last day has passed is treated as gone.
  app.get('/me/travel', { preHandler: requireAuth }, async (req) => {
    if ((await currentPlan(deps.db, req.userId)) !== 'pro') return { trip: null };
    const { rows } = await deps.db.query(
      `SELECT travel_label, travel_lat, travel_lng, to_char(travel_from, 'YYYY-MM-DD') AS from_day, to_char(travel_until, 'YYYY-MM-DD') AS until_day
       FROM users WHERE id = $1`,
      [req.userId],
    );
    const r = rows[0];
    if (!r || !r.travel_label || r.until_day < today()) return { trip: null };
    return { trip: { label: r.travel_label, lat: r.travel_lat, lng: r.travel_lng, from: r.from_day, until: r.until_day } };
  });

  // Plans a trip, replacing any earlier one. Host Pro only.
  app.put('/me/travel', { preHandler: requireAuth }, async (req) => {
    if ((await currentPlan(deps.db, req.userId)) !== 'pro') throw new AppError(403, 'pro_required', 'Travel mode is part of Host Pro');
    const trip = tripSchema.parse(req.body);
    assertTripDates(trip.from, trip.until, today());
    await deps.db.query(
      `UPDATE users SET travel_label = $2, travel_lat = $3, travel_lng = $4, travel_from = $5, travel_until = $6 WHERE id = $1`,
      [req.userId, trip.label, trip.lat, trip.lng, trip.from, trip.until],
    );
    return { trip };
  });

  app.delete('/me/travel', { preHandler: requireAuth }, async (req) => {
    await deps.db.query(
      'UPDATE users SET travel_label = NULL, travel_lat = NULL, travel_lng = NULL, travel_from = NULL, travel_until = NULL WHERE id = $1',
      [req.userId],
    );
    return { ok: true };
  });
}
