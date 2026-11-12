import { describe, expect, it } from 'vitest';
import { isCheckInOpen } from './checkIn';

const spark = { startsAt: '2026-11-12T12:00:00Z', endsAt: '2026-11-12T13:00:00Z' };

describe('isCheckInOpen', () => {
  it('opens 30 minutes before the start', () => {
    expect(isCheckInOpen(spark, new Date('2026-11-12T11:29:00Z'))).toBe(false);
    expect(isCheckInOpen(spark, new Date('2026-11-12T11:30:00Z'))).toBe(true);
  });

  it('is open during the Spark and closes when it ends', () => {
    expect(isCheckInOpen(spark, new Date('2026-11-12T12:30:00Z'))).toBe(true);
    expect(isCheckInOpen(spark, new Date('2026-11-12T13:00:01Z'))).toBe(false);
  });
});
