import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const get = (cookie: string) => t.app.inject({ method: 'GET', url: '/api/sparks/mine', headers: { cookie } });
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie } });

describe('GET /sparks/mine', () => {
  it('requires auth', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/sparks/mine' })).statusCode).toBe(401);
  });

  it('lists hosted, joined and requested Sparks with my status, soonest first', async () => {
    const h = await t.login('+919876543210', 'Host');
    const me = await t.login('+919876543211', 'Me');
    const soon = new Date(Date.now() + 3_600_000);
    const later = new Date(Date.now() + 7_200_000);
    const hosted = await insertSpark(t.deps.db, { hostId: me.userId, title: 'Mine', startsAt: later });
    const joined = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Joined', startsAt: soon });
    const pending = await insertSpark(t.deps.db, { hostId: h.userId, title: 'Pending', joinMode: 'approval', startsAt: new Date(Date.now() + 10_800_000) });
    await insertSpark(t.deps.db, { hostId: h.userId, title: 'Not mine' });
    await join(me.cookie, joined);
    await join(me.cookie, pending);

    const res = await get(me.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json().map((s: any) => [s.id, s.myStatus])).toEqual([
      [joined, 'joined'],
      [hosted, 'host'],
      [pending, 'requested'],
    ]);
  });

  it('excludes cancelled, left and long-finished Sparks', async () => {
    const h = await t.login('+919876543210', 'Host');
    const me = await t.login('+919876543211', 'Me');
    const left = await insertSpark(t.deps.db, { hostId: h.userId });
    await join(me.cookie, left);
    await t.app.inject({ method: 'POST', url: `/api/sparks/${left}/leave`, headers: { cookie: me.cookie } });
    await insertSpark(t.deps.db, { hostId: me.userId, status: 'cancelled' });
    await insertSpark(t.deps.db, { hostId: me.userId, startsAt: new Date(Date.now() - 20 * 86_400_000) });
    expect((await get(me.cookie)).json()).toEqual([]);
  });

  it('does not leak the exact venue', async () => {
    const me = await t.login('+919876543211', 'Me');
    await insertSpark(t.deps.db, { hostId: me.userId });
    const [s] = (await get(me.cookie)).json();
    expect(s.venueText).toBeUndefined();
    expect(s.exactLat).toBeUndefined();
  });
});
