import type { SparkSummary } from '../format';

export type WhenFilter = 'any' | 'now' | 'today' | 'weekend';

export const WHEN_OPTIONS: { value: WhenFilter; label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'now', label: 'Now' },
  { value: 'today', label: 'Today' },
  { value: 'weekend', label: 'This weekend' },
];

/** Whether a Spark falls in the chosen time window, judged in the viewer's local time. */
export function matchesWhen(spark: Pick<SparkSummary, 'startsAt' | 'endsAt'>, when: WhenFilter, now: Date = new Date()): boolean {
  if (when === 'any') return true;
  // TODO(human): implement the three windows for `now`, `today` and `weekend` (see the guidance below).
  return true;
}
