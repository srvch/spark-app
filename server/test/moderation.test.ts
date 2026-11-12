import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const ADMIN = '+919000000001'; // listed in ADMIN_PHONES by vitest.config.ts
const post = (cookie: string, url: string, payload: unknown) => t.app.inject({ method: 'POST', url: `/api${url}`, headers: { cookie }, payload: payload as object });
const get = (cookie: string, url: string) => t.app.inject({ method: 'GET', url: `/api${url}`, headers: { cookie } });

async function setup() {
  const admin = await t.login(ADMIN, 'Admin');
  const host = await t.login('+919876543211', 'Host');
  const member = await t.login('+919876543212', 'Member');
  const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Badminton' });
  await post(member.cookie, `/sparks/${sparkId}/join`, {});
  return { admin, host, member, sparkId };
}

describe('reporting', () => {
  it('takes a reason code and an optional note, and keeps old reason-only reports working', async () => {
    const { host, member, sparkId } = await setup();
    expect((await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'spam' })).statusCode).toBe(201);
    expect((await post(member.cookie, '/reports', { targetType: 'user', targetId: host.userId, reason: 'rude' })).statusCode).toBe(201);
    const rows = (await t.deps.db.query('SELECT reason_code, reason FROM reports ORDER BY created_at')).rows;
    expect(rows[0]).toMatchObject({ reason_code: 'spam' });
    expect(rows[1]).toMatchObject({ reason_code: 'other', reason: 'rude' });
  });

  it('rejects an unknown reason code and a report with neither code nor note', async () => {
    const { member, sparkId } = await setup();
    expect((await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'bogus' })).statusCode).toBe(400);
    expect((await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId })).statusCode).toBe(400);
  });

  it('does not create a second open report for the same target from the same person', async () => {
    const { member, sparkId } = await setup();
    const body = { targetType: 'spark', targetId: sparkId, reasonCode: 'unsafe' };
    expect((await post(member.cookie, '/reports', body)).statusCode).toBe(201);
    expect((await post(member.cookie, '/reports', body)).statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT 1 FROM reports')).rowCount).toBe(1);
  });

  it('lets a member report a chat message, but not someone outside the Spark', async () => {
    const { host, member, sparkId } = await setup();
    const outsider = await t.login('+919876543213', 'Outsider');
    const msg = await post(host.cookie, `/sparks/${sparkId}/messages`, { body: 'buy followers now' });
    const id = msg.json().id;
    expect((await post(member.cookie, '/reports', { targetType: 'message', targetId: id, reasonCode: 'spam' })).statusCode).toBe(201);
    expect((await post(outsider.cookie, '/reports', { targetType: 'message', targetId: id, reasonCode: 'spam' })).statusCode).toBe(403);
    expect((await post(member.cookie, '/reports', { targetType: 'message', targetId: '00000000-0000-0000-0000-000000000000', reasonCode: 'spam' })).statusCode).toBe(404);
  });
});

describe('admin queue', () => {
  it('shows what was reported and how many people reported it', async () => {
    const { admin, host, member, sparkId } = await setup();
    const other = await t.login('+919876543214', 'Other');
    await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'spam' });
    await post(other.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'unsafe', reason: 'dodgy' });
    const msg = (await post(host.cookie, `/sparks/${sparkId}/messages`, { body: 'hello there' })).json();
    await post(member.cookie, '/reports', { targetType: 'message', targetId: msg.id, reasonCode: 'harassment' });
    await post(member.cookie, '/reports', { targetType: 'user', targetId: host.userId, reasonCode: 'other', reason: 'x' });

    const list = (await get(admin.cookie, '/admin/reports')).json();
    const spark = list.find((r: { targetType: string }) => r.targetType === 'spark');
    expect(spark).toMatchObject({ reportCount: 2, preview: { title: 'Badminton', hostName: 'Host', status: 'active' } });
    expect(list.find((r: { targetType: string }) => r.targetType === 'message').preview).toMatchObject({ body: 'hello there', sparkTitle: 'Badminton', authorName: 'Host', hidden: false });
    expect(list.find((r: { targetType: string }) => r.targetType === 'user').preview).toMatchObject({ displayName: 'Host', suspended: false });
    expect(spark).toHaveProperty('reasonCode');
  });

  it('is for admins only', async () => {
    const { member } = await setup();
    expect((await get(member.cookie, '/admin/reports')).statusCode).toBe(403);
    expect((await post(member.cookie, '/admin/reports/00000000-0000-0000-0000-000000000000/action', { action: 'hide_message' })).statusCode).toBe(403);
  });

  it('cancel_spark cancels it, tells members, and closes every open report on it', async () => {
    const { admin, member, sparkId } = await setup();
    await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'unsafe' });
    const rid = (await t.deps.db.query('SELECT id FROM reports')).rows[0].id;
    const res = await post(admin.cookie, `/admin/reports/${rid}/action`, { action: 'cancel_spark' });
    expect(res.statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT status FROM sparks WHERE id = $1', [sparkId])).rows[0].status).toBe('cancelled');
    expect((await t.deps.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'spark_cancelled'`, [member.userId])).rowCount).toBe(1);
    expect((await t.deps.db.query('SELECT status FROM reports WHERE id = $1', [rid])).rows[0].status).toBe('reviewed');
  });

  it('hide_message hides the text from members', async () => {
    const { admin, host, member, sparkId } = await setup();
    const msg = (await post(host.cookie, `/sparks/${sparkId}/messages`, { body: 'secret rude text' })).json();
    await post(member.cookie, '/reports', { targetType: 'message', targetId: msg.id, reasonCode: 'harassment' });
    const rid = (await t.deps.db.query('SELECT id FROM reports')).rows[0].id;
    expect((await post(admin.cookie, `/admin/reports/${rid}/action`, { action: 'hide_message' })).statusCode).toBe(200);
    const list = (await get(member.cookie, `/sparks/${sparkId}/messages`)).json();
    const m = list.messages.find((x: { id: string }) => x.id === msg.id);
    expect(m.hidden).toBe(true);
    expect(m.body).toBe('');
    expect(JSON.stringify(list)).not.toContain('secret rude text');
  });

  it('refuses an action that does not fit the reported thing', async () => {
    const { admin, member, sparkId } = await setup();
    await post(member.cookie, '/reports', { targetType: 'spark', targetId: sparkId, reasonCode: 'spam' });
    const rid = (await t.deps.db.query('SELECT id FROM reports')).rows[0].id;
    expect((await post(admin.cookie, `/admin/reports/${rid}/action`, { action: 'suspend_user' })).statusCode).toBe(422);
    expect((await post(admin.cookie, `/admin/reports/${rid}/action`, { action: 'nonsense' })).statusCode).toBe(400);
    expect((await post(admin.cookie, '/admin/reports/00000000-0000-0000-0000-000000000000/action', { action: 'cancel_spark' })).statusCode).toBe(404);
  });
});

describe('suspension', () => {
  async function suspendHost() {
    const s = await setup();
    await post(s.member.cookie, '/reports', { targetType: 'user', targetId: s.host.userId, reasonCode: 'unsafe' });
    const rid = (await t.deps.db.query('SELECT id FROM reports')).rows[0].id;
    const res = await post(s.admin.cookie, `/admin/reports/${rid}/action`, { action: 'suspend_user' });
    expect(res.statusCode).toBe(200);
    return { ...s, rid };
  }

  it('cancels their active Sparks and blocks creating, joining and chatting', async () => {
    const { host, member, sparkId } = await suspendHost();
    expect((await t.deps.db.query('SELECT status FROM sparks WHERE id = $1', [sparkId])).rows[0].status).toBe('cancelled');

    const payload = { title: 'New one', category: 'study', lat: 12.97, lng: 77.59, areaLabel: 'A', venueText: 'V', startsAt: new Date(Date.now() + 7_200_000).toISOString(), durationMin: 60, capacity: 4, joinMode: 'instant' };
    const create = await post(host.cookie, '/sparks', payload);
    expect(create.statusCode).toBe(403);
    expect(create.json().error?.code ?? create.json().code).toBe('suspended');

    const other = await insertSpark(t.deps.db, { hostId: member.userId, title: 'Elsewhere' });
    expect((await post(host.cookie, `/sparks/${other}/join`, {})).statusCode).toBe(403);
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [other, host.userId]);
    expect((await post(host.cookie, `/sparks/${other}/messages`, { body: 'hi' })).statusCode).toBe(403);
  });

  it('can still sign in and read, and unsuspend restores access', async () => {
    const { admin, host, member, rid } = await suspendHost();
    expect((await get(host.cookie, '/me')).statusCode).toBe(200);
    expect((await get(host.cookie, '/me')).json().suspended).toBe(true);

    await post(member.cookie, '/reports', { targetType: 'user', targetId: host.userId, reasonCode: 'other', reason: 'again' });
    const open = (await t.deps.db.query(`SELECT id FROM reports WHERE status = 'open'`)).rows[0].id;
    expect((await post(admin.cookie, `/admin/reports/${open}/action`, { action: 'unsuspend_user' })).statusCode).toBe(200);
    expect((await get(host.cookie, '/me')).json().suspended).toBe(false);
    void rid;
  });
});
