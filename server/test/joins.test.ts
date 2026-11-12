import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { decideRequest, joinSpark } from '../src/modules/joins/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const post = (cookie: string, url: string) => t.app.inject({ method: 'POST', url, headers: { cookie } });
const del = (cookie: string, url: string) => t.app.inject({ method: 'DELETE', url, headers: { cookie } });
const statusOf = async (sparkId: string, userId: string) =>
  (await t.deps.db.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;

describe('instant join', () => {
  it('joins, notifies the host, and is idempotent', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });

    const r1 = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r1.statusCode).toBe(200);
    expect(r1.json().status).toBe('joined');
    const r2 = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r2.json().status).toBe('joined');

    const n = await t.deps.db.query(`SELECT user_id, type FROM notifications`);
    expect(n.rows).toEqual([{ user_id: h.userId, type: 'member_joined' }]);
  });

  it('queues people on the waitlist when full, instead of refusing them', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, capacity: 2 });
    const first = await t.login('+919876543212', 'First');
    await post(first.cookie, `/api/sparks/${id}/join`);
    const res = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'waitlisted', position: 1 });
  });

  it('never exceeds capacity under concurrent joins', async () => {
    const h = await t.login('+919876543210', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, capacity: 4 });
    const users = await Promise.all(
      Array.from({ length: 12 }, (_, i) => t.login(`+9198765432${String(20 + i)}`, `U${i}`)),
    );
    const results = await Promise.allSettled(users.map((u) => joinSpark(t.deps, u.userId, id)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(12); // everyone is either in or queued
    const { rows } = await t.deps.db.query(
      `SELECT count(*) FILTER (WHERE status = 'joined')::int AS joined, count(*) FILTER (WHERE status = 'waitlisted')::int AS waiting
       FROM joins WHERE spark_id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ joined: 4, waiting: 9 }); // host holds 1 of 4; never more than 4 in
  });

  it('returns 410 for cancelled Sparks and after the 15-minute grace window', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const cancelled = await insertSpark(t.deps.db, { hostId: h.userId, status: 'cancelled' });
    expect((await post(u.cookie, `/api/sparks/${cancelled}/join`)).statusCode).toBe(410);

    const startsAt = new Date(Date.now() + 3_600_000);
    const id = await insertSpark(t.deps.db, { hostId: h.userId, startsAt });
    await expect(joinSpark(t.deps, u.userId, id, new Date(startsAt.getTime() + 14 * 60_000))).resolves.toMatchObject({ status: 'joined' });
    const late = await t.login('+919876543213', 'Late');
    await expect(joinSpark(t.deps, late.userId, id, new Date(startsAt.getTime() + 16 * 60_000))).rejects.toMatchObject({ status: 410 });
  });

  it('returns 404 when the host and user have a block between them', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [h.userId, u.userId]);
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(404);
  });
});

describe('approval join', () => {
  it('creates a request, then the host accepts and the user is notified', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });

    const r = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r.json().status).toBe('requested');
    expect(await statusOf(id, u.userId)).toBe('requested');

    const forbidden = await post(u.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(forbidden.statusCode).toBe(403);

    const ok = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(ok.statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('joined');

    const types = (await t.deps.db.query(`SELECT user_id, type FROM notifications ORDER BY created_at`)).rows;
    expect(types).toEqual([
      { user_id: h.userId, type: 'join_requested' },
      { user_id: u.userId, type: 'request_accepted' },
    ]);
  });

  it('declines a request, notifies the user, and blocks re-requesting', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });
    await post(u.cookie, `/api/sparks/${id}/join`);
    await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/decline`);
    expect(await statusOf(id, u.userId)).toBe('declined');
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(403);
  });

  it('refuses to accept when the Spark filled up in the meantime', async () => {
    const h = await t.login('+919876543210', 'Host');
    const a = await t.login('+919876543211', 'A');
    const b = await t.login('+919876543212', 'B');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval', capacity: 2 });
    await post(a.cookie, `/api/sparks/${id}/join`);
    await post(b.cookie, `/api/sparks/${id}/join`);
    expect((await post(h.cookie, `/api/sparks/${id}/requests/${a.userId}/accept`)).statusCode).toBe(200);
    const res = await post(h.cookie, `/api/sparks/${id}/requests/${b.userId}/accept`);
    expect(res.statusCode).toBe(409);
  });

  it('only accepts requests that are actually pending', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });
    const res = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(res.statusCode).toBe(404);
  });
  describe('guards on decide', () => {
    const setup = async (extra: { status?: 'active' | 'cancelled'; startsAt?: Date } = {}) => {
      const h = await t.login('+919876543210', 'Host');
      const u = await t.login('+919876543211', 'User');
      const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval', ...extra });
      await post(u.cookie, `/api/sparks/${id}/join`);
      return { h, u, id };
    };

    it('refuses accept on a cancelled Spark', async () => {
      const { h, u, id } = await setup();
      await t.deps.db.query(`UPDATE sparks SET status = 'cancelled' WHERE id = $1`, [id]);
      const res = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
      expect(res.statusCode).toBe(410);
      expect(res.json().code).toBe('join_closed');
      expect(await statusOf(id, u.userId)).toBe('requested');
      const n = await t.deps.db.query(`SELECT 1 FROM notifications WHERE type = 'request_accepted'`);
      expect(n.rowCount).toBe(0);
    });

    it('refuses decline on a cancelled Spark', async () => {
      const { h, u, id } = await setup();
      await t.deps.db.query(`UPDATE sparks SET status = 'cancelled' WHERE id = $1`, [id]);
      const res = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/decline`);
      expect(res.statusCode).toBe(410);
      expect(res.json().code).toBe('join_closed');
    });

    it('refuses accept after the grace window but allows it inside', async () => {
      const startsAt = new Date(Date.now() + 3_600_000);
      const { h, u, id } = await setup({ startsAt });
      await expect(
        decideRequest(t.deps, h.userId, id, u.userId, true, new Date(startsAt.getTime() + 16 * 60_000)),
      ).rejects.toMatchObject({ status: 410 });
      expect(await statusOf(id, u.userId)).toBe('requested');
      await decideRequest(t.deps, h.userId, id, u.userId, true, new Date(startsAt.getTime() + 14 * 60_000));
      expect(await statusOf(id, u.userId)).toBe('joined');
    });

    it('refuses accept when the host blocked the requester', async () => {
      const { h, u, id } = await setup();
      await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [h.userId, u.userId]);
      expect((await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`)).statusCode).toBe(404);
      expect(await statusOf(id, u.userId)).toBe('requested');
    });

    it('refuses accept when the requester blocked the host', async () => {
      const { h, u, id } = await setup();
      await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [u.userId, h.userId]);
      expect((await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`)).statusCode).toBe(404);
      expect(await statusOf(id, u.userId)).toBe('requested');
    });

    it('still allows decline when blocked', async () => {
      const { h, u, id } = await setup();
      await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [u.userId, h.userId]);
      expect((await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/decline`)).statusCode).toBe(200);
      expect(await statusOf(id, u.userId)).toBe('declined');
    });
  });
});

describe('leave and remove', () => {
  it('lets a member leave and rejoin, but not the host', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await post(u.cookie, `/api/sparks/${id}/join`);
    expect((await post(u.cookie, `/api/sparks/${id}/leave`)).statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('left');
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).json().status).toBe('joined');

    const hostLeave = await post(h.cookie, `/api/sparks/${id}/leave`);
    expect(hostLeave.statusCode).toBe(422);
    expect(hostLeave.json().code).toBe('host_cannot_leave');
  });

  it('lets the host remove a member, notifies them, and prevents rejoining', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await post(u.cookie, `/api/sparks/${id}/join`);

    expect((await del(u.cookie, `/api/sparks/${id}/members/${u.userId}`)).statusCode).toBe(403);
    expect((await del(h.cookie, `/api/sparks/${id}/members/${u.userId}`)).statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('removed');
    const n = await t.deps.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'removed_from_spark'`, [u.userId]);
    expect(n.rowCount).toBe(1);
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(403);
  });
});

describe('accept concurrency', () => {
  it('accepts exactly capacity-1 requests when all five are accepted in parallel', async () => {
    const h = await t.login('+919876543210', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval', capacity: 2 });
    const users = await Promise.all(Array.from({ length: 5 }, (_, i) => t.login(`+9198765432${20 + i}`, `U${i}`)));
    for (const u of users) await joinSpark(t.deps, u.userId, id);
    const results = await Promise.allSettled(users.map((u) => decideRequest(t.deps, h.userId, id, u.userId, true)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected).toHaveLength(4);
    for (const r of rejected) expect(r.reason).toMatchObject({ status: 409, code: 'spark_full' });
    const { rows } = await t.deps.db.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [id]);
    expect(rows[0].n).toBe(2);
  });

  it('lets exactly one of an accept and an instant join take the last slot', async () => {
    const h = await t.login('+919876543210', 'Host');
    const requester = await t.login('+919876543211', 'Requester');
    const joiner = await t.login('+919876543212', 'Joiner');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval', capacity: 2 });
    await joinSpark(t.deps, requester.userId, id); // pending request
    // flip to instant so the second user can join directly while the request is still pending
    await t.deps.db.query(`UPDATE sparks SET join_mode = 'instant' WHERE id = $1`, [id]);
    const results = await Promise.allSettled([
      decideRequest(t.deps, h.userId, id, requester.userId, true),
      joinSpark(t.deps, joiner.userId, id),
    ]);
    // Whichever runs second, the place is never double-booked: 2 joined in total, and the other person is queued or refused.
    const { rows } = await t.deps.db.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [id]);
    expect(rows[0].n).toBe(2);
    expect(results.every((r) => r.status === 'fulfilled' || (r.reason as { code?: string }).code === 'spark_full')).toBe(true);
  });
});
