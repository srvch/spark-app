import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Chat reactions', () => {
  it('adds one reaction per person, switches it, and removes it when chosen again', async () => {
    const host = await t.login('+919800000251', 'Host');
    const a = await t.login('+919800000252', 'A');
    const b = await t.login('+919800000253', 'B');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined'), ($1, $3, 'joined')", [id, a.userId, b.userId]);
    const msg = (await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages`, headers: { cookie: host.cookie }, payload: { body: 'Hi all' } })).json();
    const react = (cookie: string, emoji: string) =>
      t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/${msg.id}/react`, headers: { cookie }, payload: { emoji } });

    await react(a.cookie, '🔥');
    await react(b.cookie, '🔥');
    let list = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages?limit=20`, headers: { cookie: a.cookie } })).json();
    expect(list.messages[0].reactions).toEqual({ counts: { '🔥': 2 }, mine: '🔥' });

    await react(a.cookie, '😂');
    list = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages?limit=20`, headers: { cookie: a.cookie } })).json();
    expect(list.messages[0].reactions).toEqual({ counts: { '🔥': 1, '😂': 1 }, mine: '😂' });

    expect((await react(a.cookie, '😂')).json()).toEqual({ mine: null });
  });

  it('refuses a reaction from someone outside the Spark', async () => {
    const host = await t.login('+919800000254', 'Host');
    const outsider = await t.login('+919800000255', 'Out');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3 * 3_600_000) });
    const msg = (await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages`, headers: { cookie: host.cookie }, payload: { body: 'Hello' } })).json();
    const res = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/${msg.id}/react`, headers: { cookie: outsider.cookie }, payload: { emoji: '👍' } });
    expect(res.statusCode).toBe(403);
  });
});
