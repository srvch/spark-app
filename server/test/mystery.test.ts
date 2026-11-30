import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { pickFromTop, scoreSpark, type Candidate } from '../src/modules/mystery/score';

const NOW = new Date('2026-12-01T06:00:00Z');
const base: Candidate = { id: 'x', category: 'fitness', startsAt: new Date(NOW.getTime() + 5 * 3_600_000), spotsLeft: 4, distanceM: 4000, hostRating: null, pastInCategory: 0, inFreeSlot: false };

describe('Mystery Spark scoring', () => {
  it('prefers a Spark in your interests and free time over one that is neither', () => {
    const fit = scoreSpark({ ...base, inFreeSlot: true }, NOW, ['fitness']).score;
    const none = scoreSpark(base, NOW, ['gaming']).score;
    expect(fit).toBeGreaterThan(none + 40);
  });

  it('says why it was chosen, with at most three reasons', () => {
    const r = scoreSpark({ ...base, inFreeSlot: true, distanceM: 500, hostRating: 4.7, spotsLeft: 2 }, NOW, ['fitness']);
    expect(r.reasons.length).toBeLessThanOrEqual(3);
    expect(r.reasons.map((x) => x.key)).toContain('interest');
  });

  it('picks one of the best three at random', () => {
    const items = [{ score: 90, n: 1 }, { score: 80, n: 2 }, { score: 70, n: 3 }, { score: 10, n: 4 }];
    const seen = new Set<number>();
    for (let i = 0; i < 30; i++) seen.add(pickFromTop(items, () => i / 30)!.n);
    expect([...seen].every((n) => n !== 4)).toBe(true);
    expect(pickFromTop([])).toBeNull();
  });
});

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const surprise = (cookie: string, body: object) => t.app.inject({ method: 'POST', url: '/api/me/mystery', headers: { cookie }, payload: body });
const here = { lat: 12.9716, lng: 77.5946 };

describe('Mystery Spark endpoint', () => {
  it('picks a Spark you have not joined, allows one reshuffle that is different, then stops', async () => {
    const host = await t.login('+919800000221', 'Host');
    const user = await t.login('+919800000222', 'User');
    const a = await insertSpark(t.deps.db, { hostId: host.userId, category: 'fitness', startsAt: new Date(Date.now() + 5 * 3_600_000) });
    const b = await insertSpark(t.deps.db, { hostId: host.userId, category: 'fitness', startsAt: new Date(Date.now() + 6 * 3_600_000) });
    const joined = await insertSpark(t.deps.db, { hostId: host.userId, category: 'fitness', startsAt: new Date(Date.now() + 7 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [joined, user.userId]);

    const first = (await surprise(user.cookie, here)).json();
    expect([a, b]).toContain(first.spark.id);
    expect(first.shufflesLeft).toBe(1);

    const again = (await surprise(user.cookie, { ...here, reshuffle: true })).json();
    expect(again.spark.id).not.toBe(first.spark.id);
    expect([a, b]).toContain(again.spark.id);
    expect(again.shufflesLeft).toBe(0);

    const third = await surprise(user.cookie, { ...here, reshuffle: true });
    expect(third.statusCode).toBe(429);
    expect(third.json().code).toBe('no_reshuffles');
  });

  it('reports that today\'s surprise has been used once a pick is made', async () => {
    const host = await t.login('+919800000224', 'Host');
    const user = await t.login('+919800000225', 'Used');
    await insertSpark(t.deps.db, { hostId: host.userId, category: 'fitness', startsAt: new Date(Date.now() + 5 * 3_600_000) });
    const before = (await t.app.inject({ method: 'GET', url: '/api/me/mystery/today', headers: { cookie: user.cookie } })).json();
    expect(before.used).toBe(false);
    await surprise(user.cookie, here);
    const after = (await t.app.inject({ method: 'GET', url: '/api/me/mystery/today', headers: { cookie: user.cookie } })).json();
    expect(after.used).toBe(true);
  });

  it('says there is nothing right now when no Spark fits', async () => {
    const user = await t.login('+919800000223', 'Lonely');
    const res = (await surprise(user.cookie, { lat: 0, lng: 0 })).json();
    expect(res.spark).toBeNull();
  });
});
