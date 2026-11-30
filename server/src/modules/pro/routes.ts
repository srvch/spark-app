import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { PLAN_LIMITS, currentPlan, planFor } from '../../lib/plans';
import { assertNotSuspended } from '../../lib/suspension';
import { config } from '../../config';
import { paymentsConfigured } from '../../lib/razorpay';
import { PRO_PERIOD_DAYS } from './constants';

const TRIAL_DAYS = 14;
const FEATURED_HOURS = 24;

/** Host Pro: the plan, a one-time free trial, featuring a Spark, and host insights. */
export function registerProRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/me/plan', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT plan, plan_until, trial_used FROM users WHERE id = $1', [req.userId]);
    const plan = planFor(rows[0]);
    return {
      plan,
      planUntil: rows[0]?.plan_until ? new Date(rows[0].plan_until).toISOString() : null,
      trialAvailable: config.proTrialEnabled && !rows[0]?.trial_used,
      priceRupees: config.proPricePaise / 100,
      periodDays: PRO_PERIOD_DAYS,
      paymentsReady: paymentsConfigured(),
      limits: PLAN_LIMITS[plan],
      proLimits: PLAN_LIMITS.pro,
      freeLimits: PLAN_LIMITS.free,
    };
  });

  // Starts a 14-day trial, once per account. Paid subscriptions will replace this when payments are connected.
  app.post('/me/plan/trial', { preHandler: requireAuth }, async (req) => {
    if (!config.proTrialEnabled) throw new AppError(403, 'trial_unavailable', 'Host Pro is coming soon');
    await assertNotSuspended(deps.db, req.userId);
    const { rows } = await deps.db.query(
      `UPDATE users SET plan = 'pro', plan_until = now() + ($2::int * interval '1 day'), trial_used = true
       WHERE id = $1 AND trial_used = false
       RETURNING plan_until`,
      [req.userId, TRIAL_DAYS],
    );
    if (rows.length === 0) throw new AppError(409, 'trial_used', 'You have already used your free trial');
    return { plan: 'pro', planUntil: new Date(rows[0].plan_until).toISOString() };
  });

  // Features one of the host's Sparks for a day. Pro hosts get a set number each month.
  app.post('/sparks/:id/feature', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const plan = await currentPlan(deps.db, req.userId);
    if (PLAN_LIMITS[plan].featuredPerMonth === 0) throw new AppError(403, 'pro_required', 'Featuring a Spark is part of Host Pro');
    const { rows: spark } = await deps.db.query('SELECT host_id, status, ends_at FROM sparks WHERE id = $1', [sparkId]);
    if (!spark[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can feature this Spark');
    if (spark[0].status !== 'active' || new Date(spark[0].ends_at).getTime() <= Date.now()) {
      throw new AppError(409, 'spark_not_active', 'Only an upcoming Spark can be featured');
    }
    const { rows: used } = await deps.db.query(
      `SELECT count(*)::int AS n FROM sparks WHERE host_id = $1 AND featured_until >= date_trunc('month', now())`,
      [req.userId],
    );
    if (used[0].n >= PLAN_LIMITS[plan].featuredPerMonth) {
      throw new AppError(429, 'feature_limit', 'You have used this month’s featured Spark. It resets next month.');
    }
    const { rows } = await deps.db.query(
      `UPDATE sparks SET featured_until = LEAST(ends_at, now() + ($2::int * interval '1 hour'))
       WHERE id = $1 RETURNING featured_until`,
      [sparkId, FEATURED_HOURS],
    );
    return { featuredUntil: new Date(rows[0].featured_until).toISOString() };
  });

  // Insights for a host's finished Sparks. Pro only.
  app.get('/me/insights', { preHandler: requireAuth }, async (req) => {
    const plan = await currentPlan(deps.db, req.userId);
    if (!PLAN_LIMITS[plan].insights) throw new AppError(403, 'pro_required', 'Host insights are part of Host Pro');
    const { rows } = await deps.db.query(
      `SELECT
         count(DISTINCT s.id)::int AS sparks,
         count(j.user_id) FILTER (WHERE j.status = 'joined' AND j.user_id <> s.host_id)::int AS joined,
         count(j.user_id) FILTER (WHERE j.status = 'joined' AND j.checked_in_at IS NOT NULL AND j.user_id <> s.host_id)::int AS checked_in,
         count(j.user_id) FILTER (WHERE j.status = 'joined' AND j.no_show_at IS NOT NULL AND j.user_id <> s.host_id)::int AS no_shows
       FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id
       WHERE s.host_id = $1 AND s.ends_at <= now() AND s.status = 'active'`,
      [req.userId],
    );
    const { rows: repeat } = await deps.db.query(
      `SELECT count(*)::int AS n FROM (
         SELECT j.user_id FROM joins j JOIN sparks s ON s.id = j.spark_id
         WHERE s.host_id = $1 AND s.ends_at <= now() AND j.status = 'joined' AND j.checked_in_at IS NOT NULL AND j.user_id <> $1
         GROUP BY j.user_id HAVING count(*) >= 2) r`,
      [req.userId],
    );
    const r = rows[0];
    const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 100));
    return {
      sparks: r.sparks,
      joined: r.joined,
      checkedIn: r.checked_in,
      noShows: r.no_shows,
      attendanceRate: pct(r.checked_in, r.joined),
      noShowRate: pct(r.no_shows, r.joined),
      repeatAttendees: repeat[0].n,
    };
  });
}
