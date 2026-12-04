import type { Db } from '../db';

/** The only events we record. Anything else is ignored, so a typo can't flood the table. */
export const ANALYTICS_EVENTS = [
  'signup',
  'guest_signup',
  'first_join',
  'join',
  'checkin',
  'spark_cancelled',
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/** Non-personal properties only: counts, categories, yes/no. Never names, phone numbers or free text. */
export type EventProps = Record<string, string | number | boolean | null>;

/**
 * Records a product event. Never throws: analytics must not break the request that caused it.
 */
export async function track(db: Db, name: AnalyticsEvent, userId: string | null, props: EventProps = {}): Promise<void> {
  try {
    await db.query('INSERT INTO analytics_events (name, user_id, props) VALUES ($1, $2, $3::jsonb)', [
      name,
      userId,
      JSON.stringify(props),
    ]);
  } catch (err) {
    console.error('analytics write failed', name, err);
  }
}

/**
 * Records a sensitive action for the admin audit log. Never throws, so a failed log line can't block the action,
 * but the failure is printed so it can be noticed.
 */
export async function audit(
  db: Db,
  actorId: string | null,
  action: string,
  target?: { type: string; id: string },
  meta: EventProps = {},
): Promise<void> {
  try {
    await db.query(
      'INSERT INTO audit_log (actor_id, action, target_type, target_id, meta) VALUES ($1, $2, $3, $4, $5::jsonb)',
      [actorId, action, target?.type ?? null, target?.id ?? null, JSON.stringify(meta)],
    );
  } catch (err) {
    console.error('audit write failed', action, err);
  }
}
