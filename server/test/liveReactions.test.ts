import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => {
  vi.restoreAllMocks();
  return t.close();
});

describe('Live reactions', () => {
  it('announces a reaction and its removal to everyone in the chat', async () => {
    const host = await t.login('+919800001801', 'Host');
    const guest = await t.login('+919800001802', 'Guest');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    const msg = await t.deps.db.query('INSERT INTO messages (spark_id, user_id, body) VALUES ($1, $2, $3) RETURNING id', [id, host.userId, 'hello']);
    const msgId = msg.rows[0].id;
    const publish = vi.spyOn(t.deps.redis, 'publish');

    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/${msgId}/react`, headers: { cookie: guest.cookie }, payload: { emoji: '🔥' } });
    const sent = JSON.parse(publish.mock.calls[0][1] as string);
    expect(publish.mock.calls[0][0]).toBe(`chat:live:${id}`);
    expect(sent).toEqual({ type: 'reaction', messageId: msgId, userId: guest.userId, emoji: '🔥' });

    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/${msgId}/react`, headers: { cookie: guest.cookie }, payload: { emoji: '🔥' } });
    expect(JSON.parse(publish.mock.calls[1][1] as string).emoji).toBeNull();
  });
});
