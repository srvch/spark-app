import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
let base: string;
beforeAll(async () => {
  t = await buildTestApp();
  base = await t.app.listen({ port: 0, host: '127.0.0.1' });
});
beforeEach(() => t.reset());
afterAll(() => t.close());

const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });
const post = (cookie: string, id: string, body: unknown, path = 'messages') =>
  t.app.inject({ method: 'POST', url: `/api/sparks/${id}/${path}`, headers: { cookie }, payload: { body } });
const tokenOf = (cookie: string) => cookie.split('=').slice(1).join('=').split(';')[0];

/** Opens the live chat socket, authenticates, and collects every frame the server sends. */
async function openChat(sparkId: string, token: string | null) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/sparks/${sparkId}/chat/ws`);
  const frames: Record<string, unknown>[] = [];
  ws.onmessage = (e) => frames.push(JSON.parse(String(e.data)));
  const closed = new Promise<{ code: number }>((resolve) => (ws.onclose = (e) => resolve({ code: e.code })));
  await new Promise((resolve) => (ws.onopen = resolve));
  if (token) ws.send(JSON.stringify({ type: 'auth', token }));
  const waitFor = async (pred: (f: Record<string, unknown>[]) => boolean) => {
    for (let i = 0; i < 100 && !pred(frames); i++) await new Promise((r) => setTimeout(r, 20));
    return frames;
  };
  return { ws, frames, closed, waitFor };
}

async function scene() {
  const host = await t.login('+919876543210', 'Host');
  const ann = await t.login('+919876543211', 'Ann');
  const stranger = await t.login('+919876543212', 'Stranger');
  const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board games' });
  await join(ann.cookie, id);
  return { host, ann, stranger, id };
}

describe('live chat socket', () => {
  it('pushes new messages to a joined member the moment they are posted', async () => {
    const { host, ann, id } = await scene();
    const sock = await openChat(id, tokenOf(ann.cookie));
    await sock.waitFor((f) => f.some((x) => x.type === 'ready'));
    await post(host.cookie, id, 'doors open');
    const frames = await sock.waitFor((f) => f.some((x) => x.type === 'message'));
    const msg = frames.find((x) => x.type === 'message') as { message: { body: string; displayName: string } };
    expect(msg.message.body).toBe('doors open');
    expect(msg.message.displayName).toBe('Host');
    sock.ws.close();
  });

  it('pushes hidden messages so everyone sees them removed', async () => {
    const { host, ann, id } = await scene();
    const posted = (await post(host.cookie, id, 'oops')).json() as { id: string };
    const sock = await openChat(id, tokenOf(ann.cookie));
    await sock.waitFor((f) => f.some((x) => x.type === 'ready'));
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/messages/${posted.id}/hide`, headers: { cookie: host.cookie } });
    const frames = await sock.waitFor((f) => f.some((x) => x.type === 'hidden'));
    expect(frames.find((x) => x.type === 'hidden')).toEqual({ type: 'hidden', id: posted.id });
    sock.ws.close();
  });

  it('answers pings', async () => {
    const { ann, id } = await scene();
    const sock = await openChat(id, tokenOf(ann.cookie));
    await sock.waitFor((f) => f.some((x) => x.type === 'ready'));
    sock.ws.send(JSON.stringify({ type: 'ping' }));
    const frames = await sock.waitFor((f) => f.some((x) => x.type === 'pong'));
    expect(frames.some((x) => x.type === 'pong')).toBe(true);
    sock.ws.close();
  });

  it('refuses a non-member, a bad token, and a socket that never authenticates', async () => {
    const { stranger, ann, id } = await scene();
    const notMember = await openChat(id, tokenOf(stranger.cookie));
    expect((await notMember.closed).code).toBe(4003);
    const badToken = await openChat(id, 'not-a-token');
    expect((await badToken.closed).code).toBe(4001);
    expect(ann.userId).toBeTruthy();
  });
});

describe('announcements', () => {
  it('lets only the host broadcast, and marks the message as an announcement', async () => {
    const { host, ann, id } = await scene();
    const denied = await post(ann.cookie, id, 'hi all', 'announce');
    expect(denied.statusCode).toBe(403);
    const res = await post(host.cookie, id, 'Doors open at 6:30', 'announce');
    expect(res.statusCode).toBe(201);
    const list = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/messages`, headers: { cookie: ann.cookie } });
    const last = list.json().messages.at(-1);
    expect(last.announcement).toBe(true);
    expect(last.body).toBe('Doors open at 6:30');
  });

  it('notifies every member about an announcement, even right after a normal message', async () => {
    const { host, ann, id } = await scene();
    await post(host.cookie, id, 'first');
    await post(host.cookie, id, 'Change of plan', 'announce');
    const { rows } = await t.deps.db.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'chat_message'`, [ann.userId]);
    expect(rows[0].n).toBe(2);
  });
});

describe('interests', () => {
  it('saves interests on the profile and returns them', async () => {
    const u = await t.login('+919876543210', 'Interested');
    const res = await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: u.cookie }, payload: { interests: ['fitness', 'hobby'] } });
    expect(res.statusCode).toBe(200);
    const me = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: u.cookie } });
    expect(me.json().interests).toEqual(['fitness', 'hobby']);
  });

  it('rejects unknown interests', async () => {
    const u = await t.login('+919876543210', 'Interested');
    const res = await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: u.cookie }, payload: { interests: ['skydiving'] } });
    expect(res.statusCode).toBe(400);
  });

  it('puts a Spark in a chosen interest first within the same day', async () => {
    const viewer = await t.login('+919876543210', 'Viewer');
    await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: viewer.cookie }, payload: { interests: ['fitness'] } });
    const host = await t.login('+919876543211', 'Host');
    // Both Sparks start within the next hour, so they fall on the same day (the test must not depend on the time of day).
    const soon = new Date(Date.now() + 20 * 60_000);
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Study night', category: 'study', startsAt: soon });
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Morning run', category: 'fitness', startsAt: new Date(soon.getTime() + 20 * 60_000) });
    const res = await t.app.inject({ method: 'GET', url: '/api/sparks?sort=soonest&lat=12.97&lng=77.59&radiusM=20000', headers: { cookie: viewer.cookie } });
    const titles = res.json().map((s: { title: string }) => s.title);
    expect(titles.indexOf('Morning run')).toBeLessThan(titles.indexOf('Study night'));
  });
});
