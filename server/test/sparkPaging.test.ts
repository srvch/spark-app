import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, makePro, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const LAT = 12.9716;
const LNG = 77.5946;

describe('nearby Sparks paging and search', () => {
  it('pages through all Sparks, 20 at a time, without repeats', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 25; i++) {
      await insertSpark(t.deps.db, { hostId: host.userId, title: `Spark ${i}`, startsAt: new Date(Date.now() + (i + 1) * 3_600_000) });
    }
    const q = (offset: number) =>
      t.app.inject({ method: 'GET', url: `/api/sparks?lat=${LAT}&lng=${LNG}&radiusM=5000&limit=20&offset=${offset}`, headers: { cookie: viewer.cookie } });
    const first = (await q(0)).json() as { id: string }[];
    const second = (await q(20)).json() as { id: string }[];
    expect(first).toHaveLength(20);
    expect(second).toHaveLength(5);
    const ids = new Set([...first, ...second].map((s) => s.id));
    expect(ids.size).toBe(25);
  });

  it('searches every Spark nearby, not just one page', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 24; i++) {
      await insertSpark(t.deps.db, { hostId: host.userId, title: `Board night ${i}`, startsAt: new Date(Date.now() + (i + 1) * 3_600_000) });
    }
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Rare kite flying', startsAt: new Date(Date.now() + 30 * 3_600_000) });
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/sparks?lat=${LAT}&lng=${LNG}&radiusM=5000&limit=20&offset=0&q=kite`,
      headers: { cookie: viewer.cookie },
    });
    const titles = (res.json() as { title: string }[]).map((s) => s.title);
    expect(titles).toEqual(['Rare kite flying']);
  });
});
