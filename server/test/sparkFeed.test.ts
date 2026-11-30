import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, makePro, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const LAT = 12.9716;
const LNG = 77.5946;
const hours = (h: number) => new Date(Date.now() + h * 3_600_000);

type Item = { id: string; title: string };
type Page = { items: Item[]; nextCursor: string | null; total: number };

async function feed(cookie: string, qs: string): Promise<{ status: number; body: Page & { code?: string } }> {
  const res = await t.app.inject({ method: 'GET', url: `/api/sparks/feed?lat=${LAT}&lng=${LNG}&radiusM=5000&${qs}`, headers: { cookie } });
  return { status: res.statusCode, body: res.json() };
}

/** Follows nextCursor until the list ends; returns every page's ids in order. */
async function walk(cookie: string, qs: string, startCursor: string | null = null): Promise<string[][]> {
  const pages: string[][] = [];
  let cursor: string | null = startCursor;
  for (let guard = 0; guard < 20; guard++) {
    const { body } = await feed(cookie, `${qs}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    pages.push(body.items.map((i) => i.id));
    cursor = body.nextCursor;
    if (!cursor) break;
  }
  return pages;
}

describe('cursor feed', () => {
  it('walks every Spark in pages with no repeats and reports the total', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 25; i++) await insertSpark(t.deps.db, { hostId: host.userId, title: `Spark ${i}`, startsAt: hours(i + 1) });
    const pages = await walk(viewer.cookie, 'limit=10&sort=soonest');
    expect(pages.map((p) => p.length)).toEqual([10, 10, 5]);
    const all = pages.flat();
    expect(new Set(all).size).toBe(25);
    const first = await feed(viewer.cookie, 'limit=10&sort=soonest');
    expect(first.body.total).toBe(25);
  });

  it('keeps going correctly when a new Spark is added between pages', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 12; i++) await insertSpark(t.deps.db, { hostId: host.userId, title: `Spark ${i}`, startsAt: hours(i + 2) });
    const first = await feed(viewer.cookie, 'limit=5&sort=soonest');
    const seen = first.body.items.map((i) => i.id);
    // A brand-new Spark that starts before everything already listed.
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Brand new', startsAt: hours(1) });
    const rest = await walk(viewer.cookie, 'limit=5&sort=soonest', first.body.nextCursor);
    const later = rest.flat();
    expect(later.some((id) => seen.includes(id))).toBe(false); // nothing repeated
    expect(new Set([...seen, ...later]).size).toBe(seen.length + later.length);
    expect(seen.length + later.length).toBe(12); // nothing skipped from the original 12
  });

  it('pages by distance and by free spots too', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 9; i++) {
      await insertSpark(t.deps.db, { hostId: host.userId, title: `Near ${i}`, startsAt: hours(i + 1), lat: LAT + i * 0.001, lng: LNG });
    }
    for (const sort of ['nearest', 'spots']) {
      const pages = await walk(viewer.cookie, `limit=4&sort=${sort}`);
      expect(pages.map((p) => p.length)).toEqual([4, 4, 1]);
      expect(new Set(pages.flat()).size).toBe(9);
    }
  });

  it('rejects a cursor that was made for another sort, or is garbage', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 4; i++) await insertSpark(t.deps.db, { hostId: host.userId, title: `S ${i}`, startsAt: hours(i + 1) });
    const first = await feed(viewer.cookie, 'limit=2&sort=soonest');
    const wrongSort = await feed(viewer.cookie, `limit=2&sort=nearest&cursor=${encodeURIComponent(first.body.nextCursor ?? '')}`);
    expect(wrongSort.status).toBe(400);
    expect(wrongSort.body.code).toBe('invalid_cursor');
    const garbage = await feed(viewer.cookie, 'limit=2&sort=soonest&cursor=not-a-cursor');
    expect(garbage.status).toBe(400);
  });

  it('applies the same search as the list endpoint', async () => {
    const host = await t.login('+919876543210', 'Host');
    const viewer = await t.login('+919876543211', 'Viewer');
    await makePro(t.deps.db, viewer.userId);
    for (let i = 0; i < 6; i++) await insertSpark(t.deps.db, { hostId: host.userId, title: `Board night ${i}`, startsAt: hours(i + 1) });
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Rare kite flying', startsAt: hours(9) });
    const { body } = await feed(viewer.cookie, 'limit=20&sort=soonest&q=kite');
    expect(body.items.map((i) => i.title)).toEqual(['Rare kite flying']);
    expect(body.total).toBe(1);
  });
});
