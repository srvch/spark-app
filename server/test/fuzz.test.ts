import { describe, expect, it } from 'vitest';
import { distanceMeters, fuzzPoint } from '../src/lib/fuzz';

describe('fuzzPoint', () => {
  const origin = { lat: 12.9716, lng: 77.5946 };

  it('stays within 500 m over many draws', () => {
    for (let i = 0; i < 2000; i++) {
      const p = fuzzPoint(origin.lat, origin.lng);
      expect(distanceMeters(origin, p)).toBeLessThanOrEqual(500.5);
    }
  });

  it('actually moves the point', () => {
    const moved = Array.from({ length: 50 }, () => fuzzPoint(origin.lat, origin.lng)).filter(
      (p) => distanceMeters(origin, p) > 10,
    );
    expect(moved.length).toBeGreaterThan(40);
  });

  it('is deterministic for a fixed random source', () => {
    const seq = [0.25, 0.5];
    let i = 0;
    const rand = () => seq[i++ % seq.length];
    const a = fuzzPoint(origin.lat, origin.lng, 500, rand);
    i = 0;
    const b = fuzzPoint(origin.lat, origin.lng, 500, rand);
    expect(a).toEqual(b);
  });
});
