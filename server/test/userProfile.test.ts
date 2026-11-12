import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const profile = (cookie: string | undefined, id: string) =>
  t.app.inject({ method: 'GET', url: `/api/users/${id}`, headers: cookie ? { cookie } : {} });
const past = (h: number) => new Date(Date.now() - h * 3_600_000);

describe('GET /users/:id', () => {
  it('requires sign-in and a real user', async () => {
    const me = await t.login('+919876543210', 'Me');
    expect((await profile(undefined, me.userId)).statusCode).toBe(401);
    expect((await profile(me.cookie, '00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
  });

  it('shows name, bio, verified badge and joined date, never the phone', async () => {
    const host = await t.login('+919876543211', 'Aarav');
    const me = await t.login('+919876543210', 'Me');
    await t.deps.db.query(`UPDATE users SET bio = 'Badminton on weekends' WHERE id = $1`, [host.userId]);
    const res = await profile(me.cookie, host.userId);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ id: host.userId, displayName: 'Aarav', bio: 'Badminton on weekends', verified: true, iFollow: false, iBlocked: false });
    expect(Math.abs(Date.now() - new Date(body.joinedAt).getTime())).toBeLessThan(60_000);
    expect(JSON.stringify(body)).not.toContain('9198765');
  });

  it('a guest is not verified', async () => {
    const me = await t.login('+919876543210', 'Me');
    const g = await t.deps.db.query(`INSERT INTO users (phone, display_name, is_guest) VALUES (NULL, 'Guest 1234', true) RETURNING id`);
    expect((await profile(me.cookie, g.rows[0].id)).json().verified).toBe(false);
  });

  it('counts hosted (ended, not cancelled) and attended (ended, joined) Sparks', async () => {
    const host = await t.login('+919876543211', 'Host');
    const other = await t.login('+919876543212', 'Other');
    const me = await t.login('+919876543210', 'Me');
    const db = t.deps.db;
    await insertSpark(db, { hostId: host.userId, startsAt: past(5) });
    await insertSpark(db, { hostId: host.userId, startsAt: past(8) });
    await insertSpark(db, { hostId: host.userId, startsAt: past(9), status: 'cancelled' });
    await insertSpark(db, { hostId: host.userId, startsAt: new Date(Date.now() + 3_600_000) }); // upcoming: not counted yet
    const othersEnded = await insertSpark(db, { hostId: other.userId, startsAt: past(6) });
    await db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [othersEnded, host.userId]);

    const body = (await profile(me.cookie, host.userId)).json();
    expect(body.hostedCount).toBe(2);
    // attended = ended Sparks where they were joined: their two ended Sparks (the host auto-joins) + the one they joined elsewhere
    expect(body.attendedCount).toBe(3);
  });

  it('lists upcoming active Sparks, not cancelled or ended ones', async () => {
    const host = await t.login('+919876543211', 'Host');
    const me = await t.login('+919876543210', 'Me');
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Soon' });
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Gone', status: 'cancelled' });
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Old', startsAt: past(5) });
    const up = (await profile(me.cookie, host.userId)).json().upcoming;
    expect(up.map((s: { title: string }) => s.title)).toEqual(['Soon']);
  });

  it('follower count and iFollow reflect follows', async () => {
    const host = await t.login('+919876543211', 'Host');
    const me = await t.login('+919876543210', 'Me');
    await t.deps.db.query(`INSERT INTO follows (user_id, kind, target) VALUES ($1, 'host', $2)`, [me.userId, host.userId]);
    const body = (await profile(me.cookie, host.userId)).json();
    expect(body).toMatchObject({ followerCount: 1, iFollow: true });
  });

  it('is hidden (404) when either person has blocked the other', async () => {
    const host = await t.login('+919876543211', 'Host');
    const me = await t.login('+919876543210', 'Me');
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [host.userId, me.userId]);
    expect((await profile(me.cookie, host.userId)).statusCode).toBe(404);
    await t.deps.db.query('DELETE FROM blocks');
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [me.userId, host.userId]);
    expect((await profile(me.cookie, host.userId)).statusCode).toBe(404);
  });
});

describe('bio on /me', () => {
  it('saves a trimmed bio, returns it, and rejects over 160 characters', async () => {
    const me = await t.login('+919876543210', 'Me');
    const patch = (payload: Record<string, unknown>) => t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: me.cookie }, payload });
    expect((await patch({ bio: '  Run club lead  ' })).json()).toMatchObject({ bio: 'Run club lead' });
    expect((await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: me.cookie } })).json().bio).toBe('Run club lead');
    expect((await patch({ bio: 'x'.repeat(161) })).statusCode).toBe(400);
    expect((await patch({ bio: '' })).json().bio).toBe('');
  });
});
