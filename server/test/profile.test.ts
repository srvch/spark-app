import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const stats = (cookie?: string) => t.app.inject({ method: 'GET', url: '/api/me/stats', headers: cookie ? { cookie } : {} });
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie } });

describe('GET /me/stats', () => {
  it('requires sign-in', async () => {
    expect((await stats()).statusCode).toBe(401);
  });

  it('is all zeros for a new user, with the member-since date', async () => {
    const me = await t.login('+919876543210', 'Me');
    const res = await stats(me.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ hosted: 0, joined: 0 });
    expect(Math.abs(Date.now() - new Date(res.json().memberSince).getTime())).toBeLessThan(60_000);
  });

  it('counts Sparks I host and Sparks I joined (not my own, not ones I left or was declined from)', async () => {
    const host = await t.login('+919876543211', 'Host');
    const me = await t.login('+919876543210', 'Me');
    await insertSpark(t.deps.db, { hostId: me.userId, title: 'Mine 1' });
    await insertSpark(t.deps.db, { hostId: me.userId, title: 'Mine 2' });
    const a = await insertSpark(t.deps.db, { hostId: host.userId, title: 'A' });
    const b = await insertSpark(t.deps.db, { hostId: host.userId, title: 'B' });
    const c = await insertSpark(t.deps.db, { hostId: host.userId, title: 'C', joinMode: 'approval' });
    await join(me.cookie, a);
    await join(me.cookie, b);
    await join(me.cookie, c); // only requested, not joined
    await t.app.inject({ method: 'POST', url: `/api/sparks/${b}/leave`, headers: { cookie: me.cookie } });
    expect((await stats(me.cookie)).json()).toMatchObject({ hosted: 2, joined: 1 });
  });

  it('does not leak other users numbers', async () => {
    const host = await t.login('+919876543211', 'Host');
    const me = await t.login('+919876543210', 'Me');
    await insertSpark(t.deps.db, { hostId: host.userId });
    expect((await stats(me.cookie)).json()).toMatchObject({ hosted: 0, joined: 0 });
  });
});
