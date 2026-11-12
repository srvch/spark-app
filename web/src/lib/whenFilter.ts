import type { SparkSummary } from '../format';

export type WhenFilter = 'any' | 'now' | 'today' | 'weekend';

export const WHEN_OPTIONS: { value: WhenFilter; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'now', label: 'Now' },
  { value: 'today', label: 'Today' },
  { value: 'weekend', label: 'This weekend' },
];

const HOUR_MS = 3_600_000;

/** Whether a Spark falls in the chosen time window, judged in the viewer's local time. */
export function matchesWhen(spark: Pick<SparkSummary, 'startsAt' | 'endsAt'>, when: WhenFilter, now: Date = new Date()): boolean {
  if (when === 'any') return true;
  const start = new Date(spark.startsAt);
  const end = new Date(spark.endsAt);
  if (when === 'now') {
    // started and not yet ended, or starting within the next hour
    return (start <= now && end > now) || (start > now && start.getTime() - now.getTime() <= HOUR_MS);
  }
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (when === 'today') return start >= startOfToday && start < startOfTomorrow;
  // weekend: Saturday 00:00 to Sunday midnight, local time
  const day = now.getDay();
  const satOffset = day === 6 ? 0 : day === 0 ? -1 : 6 - day; // days from today until this weekend's Saturday
  const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + satOffset);
  const monAfter = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate() + 2);
  return start >= sat && start < monAfter;
}
