import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Read count on chat messages', () => {
  it('counts how many others have read each message, and never goes backwards', async () => {
    const host = await t.login('+919800000181', 'Host');
    const a = await t.login('+919800000182', 'A');
    const b = await t.login('+919800000183', 'B');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined'), ($1, $3, 'joined')", [id, a.userId, b.userId]);
    const post = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages`, headers: { cookie: host.cookie }, payload: { body: 'Hello all' } });
    const seq = post.json().seq as number;

    const read = (cookie: string, s: number) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/read`, headers: { cookie }, payload: { seq: s } });
    await read(a.cookie, seq);
    const list = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages?limit=20`, headers: { cookie: host.cookie } })).json();
    expect(list.messages.find((m: { seq: number }) => m.seq === seq).readCount).toBe(1);

    await read(b.cookie, seq);
    await read(a.cookie, 0); // an older position must not undo a newer one
    const again = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages?limit=20`, headers: { cookie: host.cookie } })).json();
    expect(again.messages.find((m: { seq: number }) => m.seq === seq).readCount).toBe(2);
  });
});
