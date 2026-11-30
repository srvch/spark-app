import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const soon = (min: number) => new Date(Date.now() + min * 60_000);
const post = (cookie: string, url: string) => t.app.inject({ method: 'POST', url: `/api${url}`, headers: { cookie }, payload: {} });
const status = async (sparkId: string, userId: string) =>
  (await t.deps.db.query('SELECT checked_in_at, no_show_at FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0];

describe('Host marks who came', () => {
  it('lets the host mark a joined member as here, and only the host', async () => {
    const host = await t.login('+919800000081', 'Host');
    const member = await t.login('+919800000082', 'Member');
    const other = await t.login('+919800000083', 'Other');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(10) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, member.userId]);

    expect((await post(other.cookie, `/sparks/${id}/members/${member.userId}/came`)).statusCode).toBe(403);
    expect((await post(host.cookie, `/sparks/${id}/members/${member.userId}/came`)).statusCode).toBe(200);
    expect((await status(id, member.userId)).checked_in_at).not.toBeNull();
  });

  it('refuses before check-in opens, and clears a no-show mark when the host changes its mind', async () => {
    const host = await t.login('+919800000084', 'Host');
    const member = await t.login('+919800000085', 'Member');
    const early = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(240) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [early, member.userId]);
    expect((await post(host.cookie, `/sparks/${early}/members/${member.userId}/came`)).json().code).toBe('checkin_closed');

    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon(10) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status, no_show_at) VALUES ($1, $2, 'joined', now())", [id, member.userId]);
    expect((await post(host.cookie, `/sparks/${id}/members/${member.userId}/came`)).statusCode).toBe(200);
    expect((await status(id, member.userId)).no_show_at).toBeNull();
  });
});
