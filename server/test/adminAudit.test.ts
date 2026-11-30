import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Admin audit log', () => {
  it('records each admin action with who did it, and is read-only', async () => {
    const target = await t.login('+919800001201', 'Target');
    const reporter = await t.login('+919800001202', 'Reporter');
    const admin = await t.login('+919000000001', 'Admin');
    await t.app.inject({ method: 'POST', url: '/api/reports', headers: { cookie: reporter.cookie }, payload: { targetType: 'user', targetId: target.userId, reasonCode: 'spam' } });
    const [report] = (await t.deps.db.query('SELECT id FROM reports')).rows;
    await t.app.inject({ method: 'POST', url: `/api/admin/reports/${report.id}/action`, headers: { cookie: admin.cookie }, payload: { action: 'suspend_user' } });

    const log = (await t.app.inject({ method: 'GET', url: '/api/admin/audit', headers: { cookie: admin.cookie } })).json();
    expect(log[0]).toMatchObject({ action: 'suspend_user', targetType: 'user', targetId: target.userId, adminName: 'Admin' });

    const denied = await t.app.inject({ method: 'GET', url: '/api/admin/audit', headers: { cookie: reporter.cookie } });
    expect(denied.statusCode).toBe(403);
    const edit = await t.app.inject({ method: 'PATCH', url: '/api/admin/audit/' + log[0].id, headers: { cookie: admin.cookie }, payload: {} });
    expect(edit.statusCode).toBe(404);
  });
});
