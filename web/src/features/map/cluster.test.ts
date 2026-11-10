import { clusterPoints } from './cluster';

const project = (p: { lat: number; lng: number }) => ({ x: p.lng * 1000, y: p.lat * 1000 });
const pt = (id: string, lat: number, lng: number) => ({ id, lat, lng });

describe('clusterPoints', () => {
  it('keeps far-apart points separate', () => {
    const c = clusterPoints([pt('a', 12.9, 77.5), pt('b', 13.0, 77.6)], project, 40);
    expect(c).toHaveLength(2);
  });

  it('groups points within the pixel radius and averages the centre', () => {
    const c = clusterPoints([pt('a', 12.97, 77.6), pt('b', 12.98, 77.6), pt('c', 13.5, 77.6)], project, 40);
    expect(c).toHaveLength(2);
    expect(c[0].items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(c[0].lat).toBeCloseTo(12.975);
  });

  it('is stable for identical input and handles empty input', () => {
    const pts = [pt('a', 12.97, 77.6), pt('b', 12.971, 77.6)];
    expect(clusterPoints(pts, project, 40)).toEqual(clusterPoints(pts, project, 40));
    expect(clusterPoints([], project, 40)).toEqual([]);
  });
});
