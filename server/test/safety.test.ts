import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('safety', () => {
  it('lets a user report a Spark and a user', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    const r1 = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'spark', targetId: id, reason: 'Looks like a scam' },
    });
    const r2 = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: a.userId, reason: 'Harassment' },
    });
    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(201);
    expect((await t.deps.db.query('SELECT 1 FROM reports')).rowCount).toBe(2);
  });

  it('rejects reports with an empty reason or a missing target', async () => {
    const v = await t.login('+919876543211', 'Viewer');
    const empty = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: v.userId, reason: '' },
    });
    expect(empty.statusCode).toBe(400);
    const missing = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'spark', targetId: '00000000-0000-0000-0000-000000000000', reason: 'x' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('blocks and unblocks a user, and refuses self-blocks', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    expect((await t.app.inject({ method: 'POST', url: '/api/blocks', headers: { cookie: v.cookie }, payload: { userId: a.userId } })).statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT 1 FROM blocks')).rowCount).toBe(1);
    expect((await t.app.inject({ method: 'DELETE', url: `/api/blocks/${a.userId}`, headers: { cookie: v.cookie } })).statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT 1 FROM blocks')).rowCount).toBe(0);
    const self = await t.app.inject({ method: 'POST', url: '/api/blocks', headers: { cookie: v.cookie }, payload: { userId: v.userId } });
    expect(self.statusCode).toBe(422);
  });

  it('shows the report queue only to admins and lets them resolve reports', async () => {
    const admin = await t.login('+919000000001', 'Admin');
    const v = await t.login('+919876543211', 'Viewer');
    await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: admin.userId, reason: 'Spam' },
    });

    expect((await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: v.cookie } })).statusCode).toBe(403);

    const list = await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: admin.cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).toMatchObject({ reason: 'Spam', status: 'open', reporterName: 'Viewer' });

    const patch = await t.app.inject({
      method: 'PATCH', url: `/api/admin/reports/${list.json()[0].id}`, headers: { cookie: admin.cookie },
      payload: { status: 'reviewed' },
    });
    expect(patch.statusCode).toBe(200);
    const after = await t.app.inject({ method: 'GET', url: '/api/admin/reports?status=open', headers: { cookie: admin.cookie } });
    expect(after.json()).toHaveLength(0);
  });
});
