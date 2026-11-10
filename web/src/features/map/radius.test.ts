import { radiusBounds } from './radius';

describe('radiusBounds', () => {
  it('returns a box that contains the circle (about r metres in each direction)', () => {
    const [[s, w], [n, e]] = radiusBounds({ lat: 12.9716, lng: 77.5946 }, 1000);
    expect((n - s) * 111_320).toBeCloseTo(2000, -1);
    expect((e - w) * 111_320 * Math.cos((12.9716 * Math.PI) / 180)).toBeCloseTo(2000, -1);
    expect(s).toBeLessThan(12.9716);
    expect(n).toBeGreaterThan(12.9716);
  });
});
