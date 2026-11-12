import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
const post = (cookie: string, id: string, body: unknown) =>
  t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages`, headers: { cookie }, payload: { body } });
const list = (cookie: string, id: string, qs = '') =>
  t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages${qs}`, headers: { cookie } });
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });

async function scene() {
  const host = await t.login('+919876543210', 'Host');
  const ann = await t.login('+919876543211', 'Ann');
  const stranger = await t.login('+919876543212', 'Stranger');
  const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board games' });
  await join(ann.cookie, id);
  return { host, ann, stranger, id };
}

describe('chat access', () => {
  it('needs sign-in', async () => {
    const { id } = await scene();
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages` })).statusCode).toBe(401);
  });

  it('is for the host and joined members only', async () => {
    const { host, ann, stranger, id } = await scene();
    expect((await post(host.cookie, id, 'hello')).statusCode).toBe(201);
    expect((await post(ann.cookie, id, 'hi!')).statusCode).toBe(201);
    for (const res of [await list(stranger.cookie, id), await post(stranger.cookie, id, 'let me in')]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('not_member');
    }
  });

  it('keeps people who only asked to join (or were removed) out', async () => {
    const host = await t.login('+919876543210', 'Host');
    const asker = await t.login('+919876543211', 'Asker');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, joinMode: 'approval' });
    await join(asker.cookie, id); // requested, not joined
    expect((await list(asker.cookie, id)).statusCode).toBe(403);
  });

  it('404s for an unknown Spark', async () => {
    const u = await t.login('+919876543210', 'U');
    expect((await list(u.cookie, '00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
  });
});

describe('messages', () => {
  it('stores, trims and returns messages oldest first with the sender name', async () => {
    const { host, ann, id } = await scene();
    await post(host.cookie, id, '  first  ');
    await post(ann.cookie, id, 'second');
    const res = await list(ann.cookie, id);
    expect(res.statusCode).toBe(200);
    const { messages, open } = res.json();
    expect(open).toBe(true);
    expect(messages.map((m: any) => [m.body, m.displayName, m.userId === ann.userId])).toEqual([
      ['first', 'Host', false],
      ['second', 'Ann', true],
    ]);
    expect(typeof messages[0].seq).toBe('number');
    expect(new Date(messages[0].createdAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('rejects empty and over-long bodies', async () => {
    const { host, id } = await scene();
    for (const body of ['', '   ', 'x'.repeat(501), 42, null]) expect((await post(host.cookie, id, body)).statusCode).toBe(400);
    expect((await post(host.cookie, id, 'x'.repeat(500))).statusCode).toBe(201);
  });

  it('returns only newer messages after a cursor, never repeating one', async () => {
    const { host, ann, id } = await scene();
    await post(host.cookie, id, 'one');
    const first = (await list(ann.cookie, id)).json().messages;
    await post(host.cookie, id, 'two');
    await post(host.cookie, id, 'three');
    const next = (await list(ann.cookie, id, `?after=${first[first.length - 1].seq}`)).json().messages;
    expect(next.map((m: any) => m.body)).toEqual(['two', 'three']);
    const none = (await list(ann.cookie, id, `?after=${next[next.length - 1].seq}`)).json().messages;
    expect(none).toEqual([]);
  });

  it('gives the latest messages when there is no cursor, still oldest first', async () => {
    const { host, id } = await scene();
    for (let i = 1; i <= 5; i++) await post(host.cookie, id, `m${i}`);
    const res = (await list(host.cookie, id, '?limit=3')).json().messages;
    expect(res.map((m: any) => m.body)).toEqual(['m3', 'm4', 'm5']);
  });

  it('hides messages from someone the viewer blocked', async () => {
    const { host, ann, id } = await scene();
    await post(ann.cookie, id, 'from ann');
    await post(host.cookie, id, 'from host');
    await t.app.inject({ method: 'POST', url: '/api/blocks', headers: { cookie: host.cookie }, payload: { userId: ann.userId } });
    expect((await list(host.cookie, id)).json().messages.map((m: any) => m.body)).toEqual(['from host']);
  });

  it('limits each person to 15 messages a minute', async () => {
    const { host, id } = await scene();
    let last = 201;
    for (let i = 0; i < 16; i++) last = (await post(host.cookie, id, `m${i}`)).statusCode;
    expect(last).toBe(429);
  });
});

describe('chat window', () => {
  it('stays open until 12 hours after the Spark ends, then is read-only', async () => {
    const host = await t.login('+919876543210', 'Host');
    const justEnded = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(-2), durationMin: 60 });
    expect((await post(host.cookie, justEnded, 'still here')).statusCode).toBe(201);

    const longAgo = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(-20), durationMin: 60 });
    const res = await post(host.cookie, longAgo, 'too late');
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('chat_closed');
    const read = (await list(host.cookie, longAgo)).json();
    expect(read).toMatchObject({ open: false, closedReason: 'ended' });
  });

  it('is read-only once the Spark is cancelled', async () => {
    const host = await t.login('+919876543210', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    await post(host.cookie, id, 'before');
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/cancel`, headers: { cookie: host.cookie }, payload: {} });
    expect((await post(host.cookie, id, 'after')).statusCode).toBe(409);
    const read = (await list(host.cookie, id)).json();
    expect(read).toMatchObject({ open: false, closedReason: 'cancelled' });
    expect(read.messages).toHaveLength(1);
  });
});

describe('chat notifications', () => {
  const chatRows = async () =>
    (await t.deps.db.query(`SELECT user_id FROM notifications WHERE type = 'chat_message' ORDER BY user_id`)).rows.map((r) => r.user_id);

  it('notifies the other members, not the sender, and at most once per 10 minutes each', async () => {
    const { host, ann, id } = await scene();
    await post(ann.cookie, id, 'hello');
    expect(await chatRows()).toEqual([host.userId]);
    await post(ann.cookie, id, 'anyone there?');
    expect(await chatRows()).toEqual([host.userId]); // throttled
    await post(host.cookie, id, 'yes!');
    expect((await chatRows()).sort()).toEqual([ann.userId, host.userId].sort());
  });

  it('respects the chat notification setting', async () => {
    const { host, ann, id } = await scene();
    await t.deps.db.query('UPDATE users SET notify_chat = false WHERE id = $1', [host.userId]);
    await post(ann.cookie, id, 'hello');
    expect(await chatRows()).toEqual([]);
  });

  it('sends a push that opens the chat tab', async () => {
    const { host, ann, id } = await scene();
    await t.deps.db.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://fcm.googleapis.com/x', 'p', 'a')`,
      [host.userId],
    );
    await post(ann.cookie, id, 'hello');
    expect(t.push.sent).toHaveLength(1);
    expect(t.push.sent[0].payload).toMatchObject({ type: 'chat_message', sparkId: id, title: 'New messages in Board games', url: `/sparks/${id}?tab=chat` });
  });
});
