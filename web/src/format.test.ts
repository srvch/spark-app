import { BENGALURU_BOUNDS, formatDistance, formatStart, isHostPanelOpen, isInBengaluru, isJoinOpen, NEIGHBOURHOODS } from './format';

describe('formatDistance', () => {
  it('uses metres under 1 km and one-decimal km above', () => {
    expect(formatDistance(350)).toBe('350 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1200)).toBe('1.2 km');
  });
});

describe('formatStart', () => {
  const now = new Date('2026-11-10T09:00:00+05:30');
  it('labels today, tomorrow, and later dates', () => {
    expect(formatStart('2026-11-10T18:30:00+05:30', now)).toMatch(/^Today 6:30 PM$/);
    expect(formatStart('2026-11-11T07:00:00+05:30', now)).toMatch(/^Tomorrow 7:00 AM$/);
    expect(formatStart('2026-11-13T07:00:00+05:30', now)).toMatch(/^Fri 13 Nov, 7:00 AM$/);
  });
});

describe('NEIGHBOURHOODS', () => {
  it('all fall inside the Bengaluru bounds', () => {
    for (const n of NEIGHBOURHOODS) {
      expect(n.lat).toBeGreaterThanOrEqual(12.7);
      expect(n.lat).toBeLessThanOrEqual(13.25);
      expect(n.lng).toBeGreaterThanOrEqual(77.35);
      expect(n.lng).toBeLessThanOrEqual(77.85);
    }
  });
});

describe('isInBengaluru', () => {
  const { minLat, maxLat, minLng, maxLng } = BENGALURU_BOUNDS;
  it('accepts MG Road and rejects Delhi', () => {
    expect(isInBengaluru(12.9716, 77.5946)).toBe(true);
    expect(isInBengaluru(28.6, 77.2)).toBe(false);
  });
  it('is inclusive on every edge', () => {
    expect(isInBengaluru(minLat, 77.6)).toBe(true);
    expect(isInBengaluru(maxLat, 77.6)).toBe(true);
    expect(isInBengaluru(13, minLng)).toBe(true);
    expect(isInBengaluru(13, maxLng)).toBe(true);
  });
  it('rejects points just outside each edge', () => {
    expect(isInBengaluru(minLat - 0.001, 77.6)).toBe(false);
    expect(isInBengaluru(maxLat + 0.001, 77.6)).toBe(false);
    expect(isInBengaluru(13, minLng - 0.001)).toBe(false);
    expect(isInBengaluru(13, maxLng + 0.001)).toBe(false);
  });
});

describe('isJoinOpen', () => {
  const now = new Date('2026-11-10T09:00:00Z');
  const startedAgo = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  it('is open until 15 minutes after the start', () => {
    expect(isJoinOpen({ status: 'active', startsAt: startedAgo(-30) }, now)).toBe(true);
    expect(isJoinOpen({ status: 'active', startsAt: startedAgo(10) }, now)).toBe(true);
    expect(isJoinOpen({ status: 'active', startsAt: startedAgo(14.9) }, now)).toBe(true);
    expect(isJoinOpen({ status: 'active', startsAt: startedAgo(15.1) }, now)).toBe(false);
    expect(isJoinOpen({ status: 'cancelled', startsAt: startedAgo(-30) }, now)).toBe(false);
  });
});

describe('isHostPanelOpen', () => {
  const now = new Date('2026-11-10T09:00:00Z');
  it('is open until the Spark ends and only while active', () => {
    expect(isHostPanelOpen({ status: 'active', endsAt: '2026-11-10T09:30:00Z' }, now)).toBe(true);
    expect(isHostPanelOpen({ status: 'active', endsAt: '2026-11-10T08:59:00Z' }, now)).toBe(false);
    expect(isHostPanelOpen({ status: 'cancelled', endsAt: '2026-11-10T09:30:00Z' }, now)).toBe(false);
  });
});
