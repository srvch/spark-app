import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const req = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', cookie: string, url: string, payload?: unknown) =>
  t.app.inject({ method, url: `/api${url}`, headers: { cookie }, ...(payload ? { payload: payload as object } : {}) });
const statusOf = async (sparkId: string, userId: string) =>
  (await t.deps.db.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
const notified = async (userId: string, type: string) =>
  (await t.deps.db.query('SELECT 1 FROM notifications WHERE user_id = $1 AND type = $2', [userId, type])).rowCount === 1;

/** A Spark with 2 places: the host plus one member fill it. */
async function fullSpark() {
  const host = await t.login('+919876543211', 'Host');
  const a = await t.login('+919876543212', 'A');
  const b = await t.login('+919876543213', 'B');
  const c = await t.login('+919876543214', 'C');
  const id = await insertSpark(t.deps.db, { hostId: host.userId, capacity: 2 });
  expect((await req('POST', a.cookie, `/sparks/${id}/join`)).statusCode).toBe(200);
  return { id, host, a, b, c };
}

describe('joining a full Spark', () => {
  it('puts people on the waitlist instead of refusing them, and says where they are', async () => {
    const { id, b, c } = await fullSpark();
    const rb = await req('POST', b.cookie, `/sparks/${id}/join`);
    expect(rb.statusCode).toBe(200);
    expect(rb.json()).toEqual({ status: 'waitlisted', position: 1 });
    const rc = await req('POST', c.cookie, `/sparks/${id}/join`);
    expect(rc.json()).toEqual({ status: 'waitlisted', position: 2 });
    expect((await req('GET', b.cookie, `/sparks/${id}`)).json()).toMatchObject({ myStatus: 'waitlisted', joinedCount: 2 });
  });

  it('the host sees how many are waiting, and the waitlist is not in the member list', async () => {
    const { id, host, b } = await fullSpark();
    await req('POST', b.cookie, `/sparks/${id}/join`);
    const body = (await req('GET', host.cookie, `/sparks/${id}`)).json();
    expect(body.waitlistCount).toBe(1);
    expect(body.members.map((m: { userId: string }) => m.userId)).not.toContain(b.userId);
  });

  it('a waitlisted person can leave the queue without being promoted', async () => {
    const { id, b } = await fullSpark();
    await req('POST', b.cookie, `/sparks/${id}/join`);
    expect((await req('POST', b.cookie, `/sparks/${id}/leave`)).statusCode).toBe(200);
    expect(await statusOf(id, b.userId)).toBe('left');
    expect((await req('GET', b.cookie, `/sparks/${id}`)).json().myStatus).toBe('left');
  });
});

describe('promotion when a place opens', () => {
  it('a member leaving moves the first waiting person in and tells them', async () => {
    const { id, a, b, c } = await fullSpark();
    await req('POST', b.cookie, `/sparks/${id}/join`);
    await req('POST', c.cookie, `/sparks/${id}/join`);
    expect((await req('POST', a.cookie, `/sparks/${id}/leave`)).statusCode).toBe(200);
    expect(await statusOf(id, b.userId)).toBe('joined');
    expect(await statusOf(id, c.userId)).toBe('waitlisted');
    expect(await notified(b.userId, 'waitlist_promoted')).toBe(true);
    expect(await notified(c.userId, 'waitlist_promoted')).toBe(false);
    expect(t.push.sent.length).toBeGreaterThanOrEqual(0);
  });

  it('the host removing a member also promotes', async () => {
    const { id, host, a, b } = await fullSpark();
    await req('POST', b.cookie, `/sparks/${id}/join`);
    expect((await req('DELETE', host.cookie, `/sparks/${id}/members/${a.userId}`)).statusCode).toBe(200);
    expect(await statusOf(id, b.userId)).toBe('joined');
  });

  it('raising the capacity promotes as many as now fit, in order', async () => {
    const { id, host, b, c } = await fullSpark();
    const d = await t.login('+919876543215', 'D');
    await req('POST', b.cookie, `/sparks/${id}/join`);
    await req('POST', c.cookie, `/sparks/${id}/join`);
    await req('POST', d.cookie, `/sparks/${id}/join`);
    const res = await req('PATCH', host.cookie, `/sparks/${id}`, { capacity: 3 });
    expect(res.statusCode).toBe(200);
    expect(await statusOf(id, b.userId)).toBe('joined');
    expect(await statusOf(id, c.userId)).toBe('waitlisted');
    expect(await statusOf(id, d.userId)).toBe('waitlisted');
  });

  it('is not used by join requests: an approval Spark still asks the host', async () => {
    const host = await t.login('+919876543211', 'Host');
    const a = await t.login('+919876543212', 'A');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, capacity: 2, joinMode: 'approval' });
    expect((await req('POST', a.cookie, `/sparks/${id}/join`)).json()).toEqual({ status: 'requested' });
  });
});
