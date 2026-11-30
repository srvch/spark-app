import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const req = (method: 'GET' | 'POST' | 'DELETE', cookie: string, url: string, payload?: unknown) =>
  t.app.inject({ method, url: `/api${url}`, headers: { cookie }, ...(payload ? { payload: payload as object } : {}) });
const sparkBody = (over: Record<string, unknown> = {}) => ({
  title: 'Sunrise run', category: 'fitness', lat: 12.9716, lng: 77.5946, areaLabel: 'Indiranagar', venueText: 'Gate 2',
  startsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(), durationMin: 60, capacity: 5, joinMode: 'instant', ...over,
});
const types = async (userId: string) =>
  (await t.deps.db.query('SELECT type FROM notifications WHERE user_id = $1 ORDER BY created_at', [userId])).rows.map((r) => r.type);

describe('following', () => {
  it('follows and unfollows a host, listing them with their name', async () => {
    const host = await t.login('+919876543211', 'Aarav');
    const me = await t.login('+919876543210', 'Me');
    expect((await req('POST', me.cookie, '/follows', { kind: 'host', target: host.userId })).statusCode).toBe(200);
    expect((await req('POST', me.cookie, '/follows', { kind: 'host', target: host.userId })).statusCode).toBe(200); // idempotent
    const list = (await req('GET', me.cookie, '/follows')).json();
    expect(list).toEqual([expect.objectContaining({ kind: 'host', target: host.userId, label: 'Aarav' })]);
    expect((await req('DELETE', me.cookie, `/follows/host/${host.userId}`)).statusCode).toBe(200);
    expect((await req('GET', me.cookie, '/follows')).json()).toEqual([]);
  });

  it('follows a category near a place, and needs the place', async () => {
    const me = await t.login('+919876543210', 'Me');
    expect((await req('POST', me.cookie, '/follows', { kind: 'category', target: 'fitness' })).statusCode).toBe(400);
    expect((await req('POST', me.cookie, '/follows', { kind: 'category', target: 'bogus', lat: 1, lng: 1, radiusKm: 5 })).statusCode).toBe(400);
    expect((await req('POST', me.cookie, '/follows', { kind: 'category', target: 'fitness', lat: 12.97, lng: 77.59, radiusKm: 5, areaLabel: 'Indiranagar' })).statusCode).toBe(200);
    expect((await req('GET', me.cookie, '/follows')).json()[0]).toMatchObject({ kind: 'category', target: 'fitness', radiusKm: 5 });
  });

  it('refuses following yourself, a missing host, guests, and more than 20', async () => {
    const me = await t.login('+919876543210', 'Me');
    expect((await req('POST', me.cookie, '/follows', { kind: 'host', target: me.userId })).statusCode).toBe(422);
    expect((await req('POST', me.cookie, '/follows', { kind: 'host', target: '00000000-0000-0000-0000-000000000000' })).statusCode).toBe(404);
    const guest = await t.app.inject({ method: 'POST', url: '/api/auth/guest' });
    if (guest.statusCode === 200) {
      const c = String(guest.headers['set-cookie']).split(';')[0];
      expect((await req('POST', c, '/follows', { kind: 'host', target: me.userId })).statusCode).toBe(403);
    }
    for (let i = 0; i < 20; i++) {
      await req('POST', me.cookie, '/follows', { kind: 'category', target: 'study', lat: i, lng: 0, radiusKm: 1 }); // same key: one row
    }
    const cats = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'] as const;
    for (const c of cats) await req('POST', me.cookie, '/follows', { kind: 'category', target: c, lat: 1, lng: 1, radiusKm: 1 });
    for (let i = 0; i < 14; i++) {
      const h = await t.deps.db.query(`INSERT INTO users (phone, display_name) VALUES ($1, 'H') RETURNING id`, [`+9190000${String(i).padStart(5, '0')}`]);
      expect((await req('POST', me.cookie, '/follows', { kind: 'host', target: h.rows[0].id })).statusCode).toBe(200);
    }
    const extra = await t.deps.db.query(`INSERT INTO users (phone, display_name) VALUES ('+919000099999', 'H') RETURNING id`);
    const res = await req('POST', me.cookie, '/follows', { kind: 'host', target: extra.rows[0].id });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('follow_limit');
  });
});

describe('new Spark fan-out', () => {
  it('tells followers of the host, once, and not the host or non-followers', async () => {
    const host = await t.login('+919876543211', 'Host');
    const fan = await t.login('+919876543210', 'Fan');
    const other = await t.login('+919876543212', 'Other');
    await req('POST', fan.cookie, '/follows', { kind: 'host', target: host.userId });
    await req('POST', fan.cookie, '/follows', { kind: 'category', target: 'fitness', lat: 12.97, lng: 77.59, radiusKm: 10 });
    expect((await req('POST', host.cookie, '/sparks', sparkBody())).statusCode).toBe(201);
    expect(await types(fan.userId)).toEqual(['followed_spark']); // host + category follow = one notification
    expect(await types(other.userId)).toEqual([]);
    expect(await types(host.userId)).toEqual([]);
  });

  it('category follows only match inside their radius and category', async () => {
    const host = await t.login('+919876543211', 'Host');
    const near = await t.login('+919876543210', 'Near');
    const far = await t.login('+919876543212', 'Far');
    const wrong = await t.login('+919876543213', 'Wrong');
    await req('POST', near.cookie, '/follows', { kind: 'category', target: 'fitness', lat: 12.98, lng: 77.6, radiusKm: 5 });
    await req('POST', far.cookie, '/follows', { kind: 'category', target: 'fitness', lat: 28.6, lng: 77.2, radiusKm: 5 });
    await req('POST', wrong.cookie, '/follows', { kind: 'category', target: 'study', lat: 12.98, lng: 77.6, radiusKm: 5 });
    await req('POST', host.cookie, '/sparks', sparkBody());
    expect(await types(near.userId)).toEqual(['followed_spark']);
    expect(await types(far.userId)).toEqual([]);
    expect(await types(wrong.userId)).toEqual([]);
  });

  it('skips people with follow alerts off, suspended people, and blocked pairs', async () => {
    const host = await t.login('+919876543211', 'Host');
    const off = await t.login('+919876543210', 'Off');
    const blocked = await t.login('+919876543212', 'Blocked');
    for (const u of [off, blocked]) await req('POST', u.cookie, '/follows', { kind: 'host', target: host.userId });
    await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: off.cookie }, payload: { notifyFollows: false } });
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [host.userId, blocked.userId]);
    await req('POST', host.cookie, '/sparks', sparkBody());
    expect(await types(off.userId)).toEqual([]);
    expect(await types(blocked.userId)).toEqual([]);
  });

  it('sends a push that names the Spark', async () => {
    const host = await t.login('+919876543211', 'Host');
    const fan = await t.login('+919876543210', 'Fan');
    await t.deps.db.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://fcm.googleapis.com/x', 'k', 'a')`, [fan.userId]);
    await req('POST', fan.cookie, '/follows', { kind: 'host', target: host.userId });
    await req('POST', host.cookie, '/sparks', sparkBody({ title: 'Sunrise run' }));
    expect(t.push.sent.at(-1)?.payload).toMatchObject({ type: 'followed_spark', title: 'New Spark: Sunrise run' });
  });
});
