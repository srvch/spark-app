import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('GET /sparks radius', () => {
  it('only returns Sparks within radiusM of the point', async () => {
    const h = await t.login('+919876543210', 'Host');
    const v = await t.login('+919876543211', 'Viewer');
    // ~3 km north of the query point
    const id = await insertSpark(t.deps.db, { hostId: h.userId, lat: 12.9716 + 0.027, lng: 77.5946 });
    const q = (r: number) => t.app.inject({ method: 'GET', url: `/api/sparks?lat=12.9716&lng=77.5946&radiusM=${r}`, headers: { cookie: v.cookie } });
    expect((await q(1000)).json()).toEqual([]);
    expect((await q(5000)).json().map((s: { id: string }) => s.id)).toEqual([id]);
  });

  it('rejects a radius above 50 km', async () => {
    const v = await t.login('+919876543211', 'Viewer');
    const res = await t.app.inject({ method: 'GET', url: '/api/sparks?lat=12.9716&lng=77.5946&radiusM=60000', headers: { cookie: v.cookie } });
    expect(res.statusCode).toBe(400);
  });
});
