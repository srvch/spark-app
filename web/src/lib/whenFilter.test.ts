import { describe, expect, it } from 'vitest';
import { matchesWhen } from './whenFilter';

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo, d, h, mi);
const spark = (start: Date, mins = 60) => ({ startsAt: start.toISOString(), endsAt: new Date(start.getTime() + mins * 60_000).toISOString() });
// Thu 12 Nov 2026, 19:00 local
const now = at(2026, 10, 12, 19, 0);

describe('matchesWhen', () => {
  it('any time matches everything', () => {
    expect(matchesWhen(spark(at(2026, 0, 1)), 'any', now)).toBe(true);
  });

  it('now: started and not ended, or starting within the hour', () => {
    expect(matchesWhen(spark(at(2026, 10, 12, 18, 30), 60), 'now', now)).toBe(true); // in progress
    expect(matchesWhen(spark(at(2026, 10, 12, 19, 45)), 'now', now)).toBe(true); // within 1 hour
    expect(matchesWhen(spark(at(2026, 10, 12, 20, 30)), 'now', now)).toBe(false); // later
    expect(matchesWhen(spark(at(2026, 10, 12, 17, 0), 60), 'now', now)).toBe(false); // already ended
  });

  it('today: starts before local midnight, not after', () => {
    expect(matchesWhen(spark(at(2026, 10, 12, 22, 0)), 'today', now)).toBe(true);
    expect(matchesWhen(spark(at(2026, 10, 13, 0, 30)), 'today', now)).toBe(false);
    expect(matchesWhen(spark(at(2026, 10, 11, 23, 0)), 'today', now)).toBe(false);
  });

  it('weekend: Saturday 00:00 to Sunday midnight', () => {
    expect(matchesWhen(spark(at(2026, 10, 14, 9, 0)), 'weekend', now)).toBe(true); // Sat
    expect(matchesWhen(spark(at(2026, 10, 15, 23, 0)), 'weekend', now)).toBe(true); // Sun
    expect(matchesWhen(spark(at(2026, 10, 13, 23, 0)), 'weekend', now)).toBe(false); // Friday night
    expect(matchesWhen(spark(at(2026, 10, 16, 0, 30)), 'weekend', now)).toBe(false); // Monday
  });

  it('weekend from a Saturday or Sunday itself refers to that same weekend', () => {
    expect(matchesWhen(spark(at(2026, 10, 14, 9, 0)), 'weekend', at(2026, 10, 14, 10, 0))).toBe(true);
    expect(matchesWhen(spark(at(2026, 10, 15, 20, 0)), 'weekend', at(2026, 10, 15, 10, 0))).toBe(true);
  });
});
