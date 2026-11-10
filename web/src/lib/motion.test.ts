import { DURATION, EASE_OUT, SPRING_PANEL, SPRING_SHEET, staggerDelay } from './motion';

describe('motion presets', () => {
  it('exposes the spec springs, easing and durations', () => {
    expect(SPRING_SHEET).toEqual({ type: 'spring', stiffness: 380, damping: 36, mass: 1 });
    expect(SPRING_PANEL).toEqual({ type: 'spring', stiffness: 420, damping: 38 });
    expect(EASE_OUT).toEqual([0.2, 0.8, 0.2, 1]);
    expect(DURATION).toEqual({ fast: 0.12, base: 0.2, slow: 0.32 });
  });

  it('staggers 45 ms per row and caps at 8 rows', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBeCloseTo(0.045);
    expect(staggerDelay(7)).toBeCloseTo(0.315);
    expect(staggerDelay(20)).toBeCloseTo(0.315);
  });
});
