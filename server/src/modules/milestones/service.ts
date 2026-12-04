import type { Deps } from '../../deps';

/** A milestone key looks like "sparks_10": the number of Sparks the person has gone to. */
export const MILESTONE_KEY = /^sparks_\d+$/;

/**
 * Which milestones a person has reached, given how many Sparks they have gone to (the same count the passport shows).
 * Returns keys in the form "sparks_<n>".
 */
export const MILESTONE_COUNTS = [10, 25, 50] as const;

export function reachedMilestones(sparksWent: number): string[] {
  return MILESTONE_COUNTS.filter((n) => sparksWent >= n).map((n) => `sparks_${n}`);
}

/** How many Sparks a person has gone to: joined, not cancelled, and already ended. Matches the passport. */
export async function sparksWent(deps: Pick<Deps, 'db'>, userId: string): Promise<number> {
  const { rows } = await deps.db.query(
    `SELECT count(*)::int AS n FROM joins j JOIN sparks s ON s.id = j.spark_id
     WHERE j.user_id = $1 AND j.status = 'joined' AND s.status = 'active' AND s.ends_at < now()`,
    [userId],
  );
  return rows[0].n as number;
}

/** The milestones reached but not yet shown to the person. */
export async function unseenMilestones(deps: Pick<Deps, 'db'>, userId: string): Promise<{ sparks: number; unseen: string[] }> {
  const sparks = await sparksWent(deps, userId);
  const { rows } = await deps.db.query('SELECT milestone FROM milestones_seen WHERE user_id = $1', [userId]);
  const seen = new Set(rows.map((r) => r.milestone as string));
  return { sparks, unseen: reachedMilestones(sparks).filter((k) => !seen.has(k)) };
}

/** Records that the person has been shown these milestones, so each celebration plays once. */
export async function markMilestonesSeen(deps: Pick<Deps, 'db'>, userId: string, keys: string[]): Promise<void> {
  for (const key of keys) {
    await deps.db.query(
      'INSERT INTO milestones_seen (user_id, milestone) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, key],
    );
  }
}
