import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import type { DevicePushMessage } from '../src/lib/expoPush';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const TOKEN = 'ExponentPushToken[host-token-1]';

describe('Notification choices', () => {
  it('stops pushes for a choice switched off, but the Inbox still gets the notification', async () => {
    const sent: DevicePushMessage[] = [];
    t.deps.devicePush = { async send(messages) { sent.push(...messages); return []; } };
    const host = await t.login('+919800000131', 'Host');
    const asker = await t.login('+919800000132', 'Asker');
    await t.deps.db.query('INSERT INTO device_tokens (token, user_id) VALUES ($1, $2)', [TOKEN, host.userId]);
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * 3_600_000), capacity: 6 });
    await t.deps.db.query("UPDATE sparks SET join_mode = 'approval' WHERE id = $1", [id]);

    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie: asker.cookie }, payload: {} });
    expect(sent.filter((m) => m.to === TOKEN).length).toBe(1);

    const off = await t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie: host.cookie }, payload: { notifySparkUpdates: false } });
    expect(off.statusCode).toBe(200);
    const me = (await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: host.cookie } })).json();
    expect(me.notifySparkUpdates).toBe(false);

    const second = await t.login('+919800000133', 'Second');
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie: second.cookie }, payload: {} });
    expect(sent.filter((m) => m.to === TOKEN).length).toBe(1);

    const inbox = (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'join_requested'", [host.userId])).rows[0].n;
    expect(inbox).toBe(2);
  });
});
