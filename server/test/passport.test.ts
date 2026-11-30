import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const HOUR = 3_600_000;

describe('Spark passport', () => {
  it('stamps a category for each Spark you went to that has ended, and not for ones still to come or cancelled', async () => {
    const host = await t.login('+919800000401', 'Host');
    const guest = await t.login('+919800000402', 'Guest');
    const ended = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * HOUR), durationMin: 60, category: 'fitness' });
    const endedAgain = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 5 * HOUR), durationMin: 60, category: 'fitness' });
    const upcoming = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * HOUR), category: 'study' });
    const cancelled = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * HOUR), durationMin: 60, category: 'hobby' });
    await t.deps.db.query("UPDATE sparks SET status = 'cancelled' WHERE id = $1", [cancelled]);
    for (const id of [ended, endedAgain, upcoming, cancelled]) {
      await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    }

    const passport = (await t.app.inject({ method: 'GET', url: '/api/me/passport', headers: { cookie: guest.cookie } })).json();
    const fitness = passport.stamps.find((s: { category: string }) => s.category === 'fitness');
    expect(fitness.count).toBe(2);
    expect(fitness.firstAt).not.toBeNull();
    expect(passport.stamps.find((s: { category: string }) => s.category === 'study').count).toBe(0);
    expect(passport.stamps.find((s: { category: string }) => s.category === 'hobby').count).toBe(0);
    expect(passport.collected).toBe(1);
    expect(passport.total).toBe(7);
    expect(passport.stamps.find((s: { category: string }) => s.category === 'online').count).toBe(0);
    expect(passport.sparks).toBe(2);
  });
});
