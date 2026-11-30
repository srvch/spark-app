import type { Db } from '../db';

/** The limits each plan gets. Change numbers here, and they apply everywhere. */
export const PLAN_LIMITS = {
  free: { capacity: 5, leadMs: 24 * 3_600_000, createdPerDay: 1, repeatingSeries: 0, interestsPerDay: 3, featuredPerMonth: 0, insights: false },
  pro: { capacity: 30, leadMs: 7 * 86_400_000, createdPerDay: 30, repeatingSeries: 3, interestsPerDay: 20, featuredPerMonth: 1, insights: true },
} as const;

export type Plan = keyof typeof PLAN_LIMITS;

/** Pro is active while the plan's end date is in the future (or has no end date). */
export function planFor(row: { plan: string; plan_until: Date | string | null } | undefined, now = new Date()): Plan {
  if (!row || row.plan !== 'pro') return 'free';
  if (!row.plan_until) return 'pro';
  return new Date(row.plan_until).getTime() > now.getTime() ? 'pro' : 'free';
}

/** Reads a user's current plan. Expired Pro shows as free. */
export async function currentPlan(db: Pick<Db, 'query'>, userId: string, now = new Date()): Promise<Plan> {
  const { rows } = await db.query('SELECT plan, plan_until FROM users WHERE id = $1', [userId]);
  return planFor(rows[0], now);
}
