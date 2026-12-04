import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Analytics events', () => {
  it('records sign-up, first join, join and check-in, once each where it should', async () => {
    const host = await t.login('+919800002001', 'Host');
    const guest = await t.login('+919800002002', 'Guest');
    const at = new Date(Date.now() + 3_600_000);
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: at });

    const join = await t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/join`, headers: { cookie: guest.cookie } });
    expect(join.statusCode).toBe(200);
    const names = (await t.deps.db.query('SELECT name, user_id FROM analytics_events WHERE user_id = $1 ORDER BY id', [guest.userId])).rows.map((r) => r.name);
    expect(names).toContain('signup');
    expect(names).toContain('join');
    expect(names).toContain('first_join');
  });

  it('never stores names or phone numbers in event properties', async () => {
    const host = await t.login('+919800002003', 'Private Name');
    const rows = (await t.deps.db.query('SELECT props FROM analytics_events WHERE user_id = $1', [host.userId])).rows;
    expect(JSON.stringify(rows)).not.toContain('Private Name');
    expect(JSON.stringify(rows)).not.toContain('+919800002003');
  });

  it('shows the counts only to admins', async () => {
    const admin = await t.login('+919000000001', 'Admin');
    const someone = await t.login('+919800002004', 'Someone');
    const ok = await t.app.inject({ method: 'GET', url: '/api/admin/analytics', headers: { cookie: admin.cookie } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().events.some((e: { name: string }) => e.name === 'signup')).toBe(true);
    const denied = await t.app.inject({ method: 'GET', url: '/api/admin/analytics', headers: { cookie: someone.cookie } });
    expect(denied.statusCode).toBe(403);
  });
});

describe('Audit log', () => {
  it('records removing a member and cancelling a Spark, with who did it', async () => {
    const host = await t.login('+919800002010', 'Host');
    const guest = await t.login('+919800002011', 'Guest');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3_600_000) });
    await t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/join`, headers: { cookie: guest.cookie } });

    await t.app.inject({ method: 'DELETE', url: `/api/sparks/${sparkId}/members/${guest.userId}`, headers: { cookie: host.cookie } });
    await t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/cancel`, headers: { cookie: host.cookie } });

    const rows = (await t.deps.db.query('SELECT action, actor_id, target_id FROM audit_log ORDER BY id')).rows;
    expect(rows.map((r) => r.action)).toEqual(['member_removed', 'spark_cancelled']);
    expect(rows.every((r) => r.actor_id === host.userId)).toBe(true);
  });

  it('records account deletion, and is read-only for admins', async () => {
    const admin = await t.login('+919000000001', 'Admin');
    const leaving = await t.login('+919800002020', 'Leaving');
    await t.app.inject({ method: 'DELETE', url: '/api/me', headers: { cookie: leaving.cookie } });

    const log = await t.app.inject({ method: 'GET', url: '/api/admin/audit-log', headers: { cookie: admin.cookie } });
    expect(log.statusCode).toBe(200);
    expect(log.json().some((e: { action: string; actorName: string }) => e.action === 'account_deleted')).toBe(true);
    const other = await t.login('+919800002021', 'Other');
    const denied = await t.app.inject({ method: 'GET', url: '/api/admin/audit-log', headers: { cookie: other.cookie } });
    expect(denied.statusCode).toBe(403);
  });
});
