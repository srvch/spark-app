import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import type { PushSender } from '../src/lib/push';
import { withNotifications } from '../src/modules/notifications/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

async function setup() {
  const a = await t.login('+919876543210', 'Asha');
  const sparkId = await insertSpark(t.deps.db, { hostId: a.userId });
  return { a, sparkId };
}

async function subscribe(cookie: string, endpoint = 'https://push.example/abc') {
  return t.app.inject({
    method: 'POST',
    url: '/api/push/subscribe',
    headers: { cookie },
    payload: { endpoint, keys: { p256dh: 'p', auth: 'a' } },
  });
}

describe('notifications', () => {
  it('writes an inbox row and sends a push when subscribed', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie);
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0]).toMatchObject({ type: 'member_joined', sparkId, read: false });
    expect(t.push.sent).toHaveLength(1);
  });

  it('still writes the inbox row when push fails, and removes dead subscriptions on 410', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie);
    t.push.failWith = 410;
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'spark_cancelled', sparkId });
    });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items).toHaveLength(1);
    const subs = await t.deps.db.query('SELECT 1 FROM push_subscriptions');
    expect(subs.rowCount).toBe(0);
  });

  it('does not write notifications if the surrounding transaction rolls back', async () => {
    const { a, sparkId } = await setup();
    await expect(
      withNotifications(t.deps, async (_c, notify) => {
        notify({ userId: a.userId, type: 'member_joined', sparkId });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const n = await t.deps.db.query('SELECT 1 FROM notifications');
    expect(n.rowCount).toBe(0);
    expect(t.push.sent).toHaveLength(0);
  });

  it('marks notifications read', async () => {
    const { a, sparkId } = await setup();
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    await t.app.inject({ method: 'POST', url: '/api/notifications/read', headers: { cookie: a.cookie } });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items[0].read).toBe(true);
    expect(list.json().unread).toBe(0);
  });

  it('upserts a subscription for the same endpoint', async () => {
    const { a } = await setup();
    await subscribe(a.cookie);
    await subscribe(a.cookie);
    const subs = await t.deps.db.query('SELECT 1 FROM push_subscriptions');
    expect(subs.rowCount).toBe(1);
  });

  it('bounds push latency: a hanging send times out, inbox row stays, subscription kept', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie);
    const hangingPush: PushSender = { send: () => new Promise<void>(() => {}) };
    const deps = { ...t.deps, push: hangingPush, pushTimeoutMs: 50 };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const started = Date.now();
    await withNotifications(deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    expect(Date.now() - started).toBeLessThan(1000);
    warn.mockRestore();
    expect((await t.deps.db.query('SELECT 1 FROM notifications')).rowCount).toBe(1);
    expect((await t.deps.db.query('SELECT 1 FROM push_subscriptions')).rowCount).toBe(1);
  });

  it('delivers to other subscriptions while one hangs', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie, 'https://push.example/hang');
    await subscribe(a.cookie, 'https://push.example/ok');
    const delivered: string[] = [];
    const firstHangsPush: PushSender = {
      send: (sub) => {
        if (sub.endpoint.endsWith('/hang')) return new Promise<void>(() => {});
        delivered.push(sub.endpoint);
        return Promise.resolve();
      },
    };
    const deps = { ...t.deps, push: firstHangsPush, pushTimeoutMs: 50 };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const started = Date.now();
    await withNotifications(deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    expect(Date.now() - started).toBeLessThan(1000);
    warn.mockRestore();
    expect(delivered).toEqual(['https://push.example/ok']);
  });

  it('reassigns an endpoint to the most recent subscriber', async () => {
    const { a, sparkId } = await setup();
    const b = await t.login('+919876543211', 'Bala');
    await subscribe(a.cookie, 'https://push.example/shared');
    await subscribe(b.cookie, 'https://push.example/shared');
    const subs = await t.deps.db.query('SELECT user_id FROM push_subscriptions');
    expect(subs.rowCount).toBe(1);
    expect(subs.rows[0].user_id).toBe(b.userId);
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    expect(t.push.sent).toHaveLength(0);
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: b.userId, type: 'member_joined', sparkId });
    });
    expect(t.push.sent).toHaveLength(1);
  });
});
