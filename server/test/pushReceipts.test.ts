import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { checkPushReceipts, storeTickets } from '../src/modules/notifications/receipts';
import { ExpoPushSender } from '../src/lib/expoPush';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => {
  vi.unstubAllGlobals();
  return t.close();
});

describe('Push receipts', () => {
  it('stores accepted tickets, then removes a device Expo reports as not registered', async () => {
    const user = await t.login('+919800001401', 'Phone');
    await t.deps.db.query('INSERT INTO device_tokens (user_id, token) VALUES ($1, $2)', [user.userId, 'ExponentPushToken[dead]']);

    // Expo accepts the push: the ticket is stored, to check its receipt later.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [{ status: 'ok', id: 'ticket-1' }] }), { status: 200 })));
    const sender = new ExpoPushSender((tickets) => storeTickets(t.deps.db, tickets));
    await sender.send([{ to: 'ExponentPushToken[dead]', title: 'Hi', data: {} }]);
    const stored = await t.deps.db.query('SELECT count(*)::int AS n FROM push_tickets');
    expect(stored.rows[0].n).toBe(1);

    // Twenty minutes later, Expo's receipt says the device is gone.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { 'ticket-1': { status: 'error', details: { error: 'DeviceNotRegistered' } } } }), { status: 200 })));
    const removed = await checkPushReceipts(t.deps.db, new Date(Date.now() + 20 * 60_000));
    expect(removed).toBe(1);
    const tokens = await t.deps.db.query("SELECT count(*)::int AS n FROM device_tokens WHERE token = 'ExponentPushToken[dead]'");
    expect(tokens.rows[0].n).toBe(0);
    const left = await t.deps.db.query('SELECT count(*)::int AS n FROM push_tickets');
    expect(left.rows[0].n).toBe(0);
  });
});
