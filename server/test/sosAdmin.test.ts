import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('SOS for admins', () => {
  it('lists open alerts for admins only, and drops them once the person is safe', async () => {
    const host = await t.login('+919800000701', 'Host');
    const guest = await t.login('+919800000702', 'Guest');
    const admin = await t.login('+919000000001', 'Admin');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000), title: 'Night walk' });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/sos`, headers: { cookie: guest.cookie }, payload: { lat: 12.97, lng: 77.6 } });

    const denied = await t.app.inject({ method: 'GET', url: '/api/admin/sos', headers: { cookie: guest.cookie } });
    expect(denied.statusCode).toBe(403);

    const list = (await t.app.inject({ method: 'GET', url: '/api/admin/sos', headers: { cookie: admin.cookie } })).json();
    expect(list.alerts).toHaveLength(1);
    expect(list.alerts[0]).toMatchObject({ sender: 'Guest', sparkTitle: 'Night walk', hostName: 'Host', lat: 12.97, lng: 77.6 });

    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/sos/resolve`, headers: { cookie: guest.cookie }, payload: {} });
    const after = (await t.app.inject({ method: 'GET', url: '/api/admin/sos', headers: { cookie: admin.cookie } })).json();
    expect(after.alerts).toHaveLength(0);
  });
});
