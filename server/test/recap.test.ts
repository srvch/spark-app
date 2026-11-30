import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Check-in recap and kudos', () => {
  it('opens after the Spark ends, to people who came, and gives kudos between them', async () => {
    const host = await t.login('+919800000191', 'Host');
    const a = await t.login('+919800000192', 'A');
    const b = await t.login('+919800000193', 'B');
    const outsider = await t.login('+919800000194', 'Out');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status, checked_in_at) VALUES ($1, $2, 'joined', now()), ($1, $3, 'joined', now())", [id, a.userId, b.userId]);

    const recap = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: a.cookie } })).json();
    expect(recap).toMatchObject({ minutes: 60, cameCount: 2, yourSparksThisMonth: 1 });
    expect(recap.people.map((p: { userId: string }) => p.userId)).toEqual([b.userId]);
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: outsider.cookie } })).statusCode).toBe(403);

    const give = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/kudos`, headers: { cookie: a.cookie }, payload: { userId: b.userId } });
    expect(give.statusCode).toBe(200);
    const after = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: b.cookie } })).json();
    expect(after.people.find((p: { userId: string }) => p.userId === a.userId)).toMatchObject({ kudos: 0, mine: false });
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: a.cookie } })).json().people[0]).toMatchObject({ kudos: 1, mine: true });
  });

  it('does not open before the Spark ends', async () => {
    const host = await t.login('+919800000195', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3_600_000) });
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/recap`, headers: { cookie: host.cookie } })).json().code).toBe('not_ended');
  });
});
