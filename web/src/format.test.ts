import { formatDistance, formatStart, NEIGHBOURHOODS } from './format';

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
