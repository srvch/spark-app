import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const ADMIN = '+919000000001'; // listed in ADMIN_PHONES by vitest.config.ts
const send = (cookie: string | undefined, payload: unknown) =>
  t.app.inject({ method: 'POST', url: '/api/feedback', headers: cookie ? { cookie } : {}, payload: payload as object });
const good = { kind: 'bug', title: 'Map freezes', body: 'It freezes when I pan quickly on the map.', page: '/' };

describe('POST /feedback', () => {
  it('needs sign-in', async () => {
    expect((await send(undefined, good)).statusCode).toBe(401);
  });

  it('stores a feature request or a bug report from a signed-in user', async () => {
    const me = await t.login('+919876543210', 'Me');
    expect((await send(me.cookie, good)).statusCode).toBe(201);
    expect((await send(me.cookie, { kind: 'feature', title: 'Dark maps', body: 'A dark map would be easier at night.' })).statusCode).toBe(201);
    const rows = (await t.deps.db.query('SELECT kind, title, page, status FROM feedback ORDER BY created_at')).rows;
    expect(rows).toEqual([
      { kind: 'bug', title: 'Map freezes', page: '/', status: 'open' },
      { kind: 'feature', title: 'Dark maps', page: null, status: 'open' },
    ]);
  });

  it('rejects an unknown kind, and text that is too short or too long', async () => {
    const me = await t.login('+919876543210', 'Me');
    expect((await send(me.cookie, { ...good, kind: 'praise' })).statusCode).toBe(400);
    expect((await send(me.cookie, { ...good, title: 'hi' })).statusCode).toBe(400);
    expect((await send(me.cookie, { ...good, body: 'short' })).statusCode).toBe(400);
    expect((await send(me.cookie, { ...good, body: 'x'.repeat(2001) })).statusCode).toBe(400);
  });

  it('limits how much one person can send in an hour', async () => {
    const me = await t.login('+919876543210', 'Me');
    for (let i = 0; i < 5; i++) expect((await send(me.cookie, good)).statusCode).toBe(201);
    const res = await send(me.cookie, good);
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('rate_limited');
  });
});

describe('admin feedback list', () => {
  it('lists open feedback to admins only, and can mark it done', async () => {
    const me = await t.login('+919876543210', 'Me');
    await send(me.cookie, good);
    const admin = await t.login(ADMIN, 'Admin');
    const list = await t.app.inject({ method: 'GET', url: '/api/admin/feedback', headers: { cookie: admin.cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual([expect.objectContaining({ kind: 'bug', title: 'Map freezes', author: 'Me', status: 'open' })]);
    const id = list.json()[0].id;

    const denied = await t.app.inject({ method: 'GET', url: '/api/admin/feedback', headers: { cookie: me.cookie } });
    expect(denied.statusCode).toBe(403);

    const done = await t.app.inject({
      method: 'PATCH', url: `/api/admin/feedback/${id}`, headers: { cookie: admin.cookie }, payload: { status: 'done' },
    });
    expect(done.statusCode).toBe(200);
    const after = await t.app.inject({ method: 'GET', url: '/api/admin/feedback', headers: { cookie: admin.cookie } });
    expect(after.json()).toEqual([]);
  });
});
