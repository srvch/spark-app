import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const VENUE = { lat: 12.9716, lng: 77.5946 };
const post = (cookie: string, url: string, payload: object) => t.app.inject({ method: 'POST', url: `/api${url}`, headers: { cookie }, payload });

describe('Arrival check-in at the venue', () => {
  it('counts only when the phone is at the venue, during the window', async () => {
    const host = await t.login('+919800000231', 'Host');
    const member = await t.login('+919800000232', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 10 * 60_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, member.userId]);
    const far = await post(member.cookie, `/sparks/${id}/arrive`, { lat: 12.99, lng: 77.6 });
    expect(far.json().code).toBe('not_at_venue');
    const here = await post(member.cookie, `/sparks/${id}/arrive`, { ...VENUE });
    expect(here.statusCode).toBe(200);
    const row = (await t.deps.db.query('SELECT checked_in_at FROM joins WHERE spark_id = $1 AND user_id = $2', [id, member.userId])).rows[0];
    expect(row.checked_in_at).not.toBeNull();
  });
});

describe('Access needs', () => {
  it('shows the access needs a host picked on the Spark', async () => {
    const host = await t.login('+919800000233', 'Host');
    const member = await t.login('+919800000234', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, member.userId]);
    await t.deps.db.query("UPDATE sparks SET access_needs = ARRAY['step_free','quiet'] WHERE id = $1", [id]);
    const extras = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/extras`, headers: { cookie: member.cookie } })).json();
    expect(extras.accessNeeds).toEqual(['step_free', 'quiet']);
  });
});

describe('Keep in touch after a Spark', () => {
  it('connects two people only when both ask, and the recap shows it', async () => {
    const host = await t.login('+919800000235', 'Host');
    const a = await t.login('+919800000236', 'A');
    const b = await t.login('+919800000237', 'B');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status, checked_in_at) VALUES ($1, $2, 'joined', now()), ($1, $3, 'joined', now())", [id, a.userId, b.userId]);
    const first = await post(a.cookie, `/sparks/${id}/keep-in-touch`, { userId: b.userId });
    expect(first.json().status).toBe('pending');
    const second = await post(b.cookie, `/sparks/${id}/keep-in-touch`, { userId: a.userId });
    expect(second.json().status).toBe('connected');
    const recap = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: a.cookie } })).json();
    expect(recap.people[0].touch).toBe('connected');
  });

  it('refuses keep-in-touch for someone who did not come', async () => {
    const host = await t.login('+919800000238', 'Host');
    const a = await t.login('+919800000239', 'A');
    const stranger = await t.login('+919800000240', 'Stranger');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status, checked_in_at) VALUES ($1, $2, 'joined', now())", [id, a.userId]);
    expect((await post(a.cookie, `/sparks/${id}/keep-in-touch`, { userId: stranger.userId })).json().code).toBe('not_attended');
  });
});
