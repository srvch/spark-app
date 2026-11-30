import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** A start time 2 days ahead, at 7pm in India. Returns the start and its free-time slot. */
function eveningStart(): { at: Date; slot: string } {
  const d = new Date(Date.now() + 2 * 86_400_000);
  d.setUTCHours(13, 30, 0, 0); // 19:00 in India
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  return { at: d, slot: `${DAY_NAMES[ist.getUTCDay()]}-evening` };
}

describe('Free time', () => {
  it('saves free slots, and refuses ones that are not in the list', async () => {
    const user = await t.login('+919800000211', 'Asha');
    const bad = await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: user.cookie }, payload: { freeSlots: ['someday'] } });
    expect(bad.statusCode).toBe(422);
    const ok = await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: user.cookie }, payload: { freeSlots: ['sat-morning', 'sun-evening'] } });
    expect(ok.statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: user.cookie } })).json().freeSlots).toEqual(['sat-morning', 'sun-evening']);
  });

  it('suggests Sparks that start when you are usually free, and no others', async () => {
    const host = await t.login('+919800000212', 'Host');
    const user = await t.login('+919800000213', 'User');
    const { at, slot } = eveningStart();
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: at });
    const other = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: at, title: 'Elsewhere' });
    await t.deps.db.query("UPDATE users SET free_slots = $2 WHERE id = $1", [user.userId, [slot]]);
    const found = (await t.app.inject({ method: 'GET', url: '/api/me/free-time-sparks?lat=12.9716&lng=77.5946&radiusM=5000', headers: { cookie: user.cookie } })).json();
    expect(found.items.map((i: { id: string }) => i.id)).toEqual(expect.arrayContaining([id]));
    expect(found.items.map((i: { id: string }) => i.id)).toContain(other);
    await t.deps.db.query("UPDATE users SET free_slots = '{}' WHERE id = $1", [user.userId]);
    const none = (await t.app.inject({ method: 'GET', url: '/api/me/free-time-sparks?lat=12.9716&lng=77.5946&radiusM=5000', headers: { cookie: user.cookie } })).json();
    expect(none.items).toHaveLength(0);
    expect(none.hasSlots).toBe(false);
  });
});

describe('Safety sharing', () => {
  it('shares a location only inside the Spark window, and stops when asked', async () => {
    const host = await t.login('+919800000214', 'Host');
    const soon = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 60 * 60_000) });
    const far = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 10 * 3_600_000) });
    expect((await t.app.inject({ method: 'POST', url: `/api/sparks/${far}/safety-share`, headers: { cookie: host.cookie }, payload: {} })).statusCode).toBe(422);

    const share = (await t.app.inject({ method: 'POST', url: `/api/sparks/${soon}/safety-share`, headers: { cookie: host.cookie }, payload: {} })).json();
    expect(share.url).toMatch(/\/safe\/[0-9a-f]{48}$/);
    const loc = await t.app.inject({ method: 'POST', url: `/api/safety-shares/${share.token}/location`, headers: { cookie: host.cookie }, payload: { lat: 12.97, lng: 77.6 } });
    expect(loc.statusCode).toBe(200);
    const page = await t.app.inject({ method: 'GET', url: `/safe/${share.token}` });
    expect(page.body).toContain('Host');
    expect(page.body).toContain('Last location');

    await t.app.inject({ method: 'POST', url: `/api/safety-shares/${share.token}/stop`, headers: { cookie: host.cookie }, payload: {} });
    const after = await t.app.inject({ method: 'POST', url: `/api/safety-shares/${share.token}/location`, headers: { cookie: host.cookie }, payload: { lat: 12.97, lng: 77.6 } });
    expect(after.statusCode).toBe(410);
    expect((await t.app.inject({ method: 'GET', url: `/safe/${share.token}` })).body).toContain('This share has ended');
  });
});
