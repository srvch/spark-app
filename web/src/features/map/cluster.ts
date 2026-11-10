export interface Point {
  lat: number;
  lng: number;
}

export interface Cluster<T extends Point> {
  lat: number;
  lng: number;
  items: T[];
}

/**
 * Greedy pixel-radius clustering: each item joins the first cluster whose centre is within
 * `radiusPx` on screen, otherwise starts its own. `project` maps a point to container pixels.
 * Order-stable, so pins don't reshuffle between renders at the same zoom.
 */
export function clusterPoints<T extends Point>(
  items: T[],
  project: (p: Point) => { x: number; y: number },
  radiusPx: number,
): Cluster<T>[] {
  const out: Array<Cluster<T> & { x: number; y: number }> = [];
  for (const item of items) {
    const { x, y } = project(item);
    const hit = out.find((c) => Math.hypot(c.x - x, c.y - y) <= radiusPx);
    if (hit) {
      hit.items.push(item);
      const n = hit.items.length;
      hit.lat = hit.items.reduce((a, i) => a + i.lat, 0) / n;
      hit.lng = hit.items.reduce((a, i) => a + i.lng, 0) / n;
    } else {
      out.push({ lat: item.lat, lng: item.lng, items: [item], x, y });
    }
  }
  return out.map(({ lat, lng, items: its }) => ({ lat, lng, items: its }));
}
