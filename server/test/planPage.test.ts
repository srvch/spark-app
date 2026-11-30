import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Shared plan page', () => {
  it('shows the plan to anyone with the link, without sign-in', async () => {
    const host = await t.login('+919800000091', 'Host');
    const member = await t.login('+919800000092', 'Ravi');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board game <night>', startsAt: new Date(Date.now() + 3 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, member.userId]);
    const share = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/share`, headers: { cookie: member.cookie } });
    const { token } = share.json();
    const page = await t.app.inject({ method: 'GET', url: `/plan/${token}` });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('Board game &lt;night&gt;');
    expect(page.body).toContain('Ravi is going');
    expect(page.body).not.toContain('<night>');
  });

  it('says so for a bad link, and for a plan that has ended', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/plan/not-a-token' })).statusCode).toBe(404);
    const host = await t.login('+919800000093', 'Host');
    const member = await t.login('+919800000094', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, member.userId]);
    const token = 'a'.repeat(32);
    await t.deps.db.query('INSERT INTO plan_shares (token, user_id, spark_id, expires_at) VALUES ($1, $2, $3, now() - interval \'1 hour\')', [token, member.userId, id]);
    expect((await t.app.inject({ method: 'GET', url: `/plan/${token}` })).statusCode).toBe(410);
  });
});
