import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterEach(() => vi.unstubAllGlobals());
afterAll(() => t.close());

const walk = (cookie: string, id: string) =>
  t.app.inject({ method: 'GET', url: `/api/sparks/${id}/walk?lat=12.9352&lng=77.6245`, headers: { cookie } });

describe('Walk time to a Spark', () => {
  it('uses the routing service for the walk, in minutes and metres', async () => {
    const host = await t.login('+919800000171', 'Host');
    const viewer = await t.login('+919800000172', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      expect(String(url)).toContain('router.project-osrm.org/route/v1/foot/');
      return new Response(JSON.stringify({ routes: [{ duration: 120, distance: 4000 }] }), { status: 200 });
    }));
    const res = await walk(viewer.cookie, id);
    // 4 km at walking speed (4.8 km/h) is about 50 minutes, whatever the driving time says.
    expect(res.json()).toEqual({ minutes: 50, distanceM: 4000, source: 'route' });
  });

  it('falls back to a straight-line estimate when the routing service does not answer', async () => {
    const host = await t.login('+919800000173', 'Host');
    const viewer = await t.login('+919800000174', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const res = await walk(viewer.cookie, id).then((r) => r.json());
    expect(res.source).toBe('estimate');
    expect(res.minutes).toBeGreaterThanOrEqual(1);
    expect(res.distanceM).toBeGreaterThan(0);
  });

  it('remembers an answer for a few minutes, so the same walk is not asked again', async () => {
    const host = await t.login('+919800000175', 'Host');
    const viewer = await t.login('+919800000176', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ routes: [{ duration: 300, distance: 350 }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await walk(viewer.cookie, id);
    await walk(viewer.cookie, id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
