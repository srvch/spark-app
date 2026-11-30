import { describe, expect, it } from 'vitest';
import { walkRouteUrl } from '../src/modules/features/walk';

describe('Walk routing server', () => {
  it('builds the route request for the configured server and profile', () => {
    const url = walkRouteUrl({ lat: 12.97, lng: 77.59 }, { lat: 12.9, lng: 77.6 }, 'http://osrm.internal:5000', 'foot');
    expect(url).toBe('http://osrm.internal:5000/route/v1/foot/77.59,12.97;77.6,12.9?overview=false');
  });

  it('uses the public server by default', () => {
    expect(walkRouteUrl({ lat: 1, lng: 2 }, { lat: 3, lng: 4 })).toMatch(/^https:\/\/router\.project-osrm\.org\/route\/v1\//);
  });
});
