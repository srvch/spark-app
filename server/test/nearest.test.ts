import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const hours = (h: number) => new Date(Date.now() + h * 3_600_000);

describe('GET /sparks ordering', () => {
  it('lists the nearest Spark first, regardless of start time', async () => {
    const h = await t.login('+919876543210', 'Host');
    const v = await t.login('+919876543211', 'Viewer');
    // viewer searches from (12.9716, 77.5946); latitude offsets of 0.0045° ≈ 500 m
    const far = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Far', lat: 12.9716 + 0.027, startsAt: hours(1) });
    const near = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Near', lat: 12.9716 + 0.0045, startsAt: hours(5) });
    const mid = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Mid', lat: 12.9716 + 0.0135, startsAt: hours(3) });
    const res = await t.app.inject({ method: 'GET', url: '/api/sparks?lat=12.9716&lng=77.5946&radiusM=5000', headers: { cookie: v.cookie } });
    expect(res.json().map((s: { id: string }) => s.id)).toEqual([near, mid, far]);
  });

  it('breaks distance ties by start time', async () => {
    const h = await t.login('+919876543210', 'Host');
    const v = await t.login('+919876543211', 'Viewer');
    const later = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Later', lat: 12.98, startsAt: hours(4) });
    const sooner = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Sooner', lat: 12.98, startsAt: hours(2) });
    const res = await t.app.inject({ method: 'GET', url: '/api/sparks?lat=12.9716&lng=77.5946&radiusM=5000', headers: { cookie: v.cookie } });
    expect(res.json().map((s: { id: string }) => s.id)).toEqual([sooner, later]);
  });
});
