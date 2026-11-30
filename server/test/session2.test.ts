import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const get = (cookie: string, url: string) => t.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (cookie: string, url: string, payload?: object) => t.app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as object });
const del = (cookie: string, url: string) => t.app.inject({ method: 'DELETE', url, headers: { cookie } });
const soon = (min: number) => new Date(Date.now() + min * 60_000);
const ago = (min: number) => new Date(Date.now() - min * 60_000);

describe('Reviews after a Spark', () => {
  it('only members can review, and only after the Spark has ended', async () => {
    const host = await t.login('+919876543210', 'Host');
    const guest = await t.login('+919876543211', 'Guest');
    const other = await t.login('+919876543212', 'Other');
    const future = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(180) });
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [future, guest.userId]);
    expect((await post(guest.cookie, `/api/sparks/${future}/review`, { rating: 5 })).statusCode).toBe(422);

    const past = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: ago(180) });
    await t.deps.db.query(`UPDATE sparks SET ends_at = now() - interval '60 minutes' WHERE id = $1`, [past]);
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [past, guest.userId]);
    expect((await post(other.cookie, `/api/sparks/${past}/review`, { rating: 4 })).statusCode).toBe(403);
    expect((await post(guest.cookie, `/api/sparks/${past}/review`, { rating: 4, comment: 'Great session' })).statusCode).toBe(200);

    const list = (await get(guest.cookie, `/api/sparks/${past}/reviews`)).json();
    expect(list.count).toBe(1);
    expect(list.average).toBe(4);
    expect(list.reviews[0].mine).toBe(true);
    expect((await get(other.cookie, `/api/sparks/${past}/reviews`)).statusCode).toBe(403);
  });
});

describe('Waitlist position', () => {
  it('tells a waitlisted person their place in line', async () => {
    const host = await t.login('+919876543210', 'Host');
    const a = await t.login('+919876543211', 'A');
    const b = await t.login('+919876543212', 'B');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(180), capacity: 2 });
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status, updated_at) VALUES ($1, $2, 'waitlisted', now() - interval '2 minutes')`, [sparkId, a.userId]);
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status, updated_at) VALUES ($1, $2, 'waitlisted', now())`, [sparkId, b.userId]);
    expect((await get(a.cookie, `/api/sparks/${sparkId}`)).json().myWaitPosition).toBe(1);
    expect((await get(b.cookie, `/api/sparks/${sparkId}`)).json().myWaitPosition).toBe(2);
  });
});

describe('Account deletion', () => {
  it('removes personal details, cancels hosted Sparks, and ends the sign-in', async () => {
    const host = await t.login('+919876543210', 'Host');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(180) });
    const r = await del(host.cookie, '/api/me'); if (r.statusCode !== 200) console.log('DBG', r.body); expect(r.statusCode).toBe(200);
    const row = (await t.deps.db.query('SELECT phone, display_name, deleted_at FROM users WHERE id = $1', [host.userId])).rows[0];
    // The number is kept for 30 days, so the account can be restored. It is freed later by the retention job.
    expect(row.phone.startsWith('deleted:')).toBe(false);
    expect(row.display_name).toBeNull();
    expect(row.deleted_at).not.toBeNull();
    const s = (await t.deps.db.query('SELECT status FROM sparks WHERE id = $1', [sparkId])).rows[0];
    expect(s.status).toBe('cancelled');
    expect((await get(host.cookie, '/api/me')).statusCode).toBe(401);
  });
});
