const LEAD_MS = 30 * 60_000; // check-in opens 30 minutes before the start

export const SKILL_LABELS: Record<string, string> = { any: 'Any level', beginner: 'Beginner', intermediate: 'Intermediate' };

/** "I'm here" is offered from 30 minutes before a Spark starts until it ends. */
export function isCheckInOpen(s: { startsAt: string; endsAt: string }, now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= new Date(s.startsAt).getTime() - LEAD_MS && t <= new Date(s.endsAt).getTime();
}
