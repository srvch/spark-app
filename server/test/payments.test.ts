import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { config } from '../src/config';

let t: TestCtx;
const KEY_ID = 'rzp_test_key';
const KEY_SECRET = 'test_secret_value';
const WEBHOOK = 'test_webhook_secret';
beforeAll(async () => (t = await buildTestApp()));
beforeEach(async () => {
  await t.reset();
  config.razorpayKeyId = KEY_ID;
  config.razorpayKeySecret = KEY_SECRET;
  config.razorpayWebhookSecret = WEBHOOK;
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).startsWith('https://api.razorpay.com/')) {
      return new Response(JSON.stringify({ id: 'order_TEST1', amount: 29900, currency: 'INR' }), { status: 200 });
    }
    return realFetch(url, init);
  }));
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => t.close());

const sign = (secret: string, text: string) => createHmac('sha256', secret).update(text).digest('hex');

describe('Host Pro payments with Razorpay', () => {
  it('says payments are not set up when the keys are missing', async () => {
    config.razorpayKeyId = '';
    const user = await t.login('+919800000111', 'Payer');
    const res = await t.app.inject({ method: 'POST', url: '/api/me/plan/checkout', headers: { cookie: user.cookie } });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe('payments_unavailable');
  });

  it('creates an order, and gives Host Pro only once the signature checks out', async () => {
    const user = await t.login('+919800000112', 'Payer');
    const checkout = await t.app.inject({ method: 'POST', url: '/api/me/plan/checkout', headers: { cookie: user.cookie } });
    expect(checkout.statusCode).toBe(200);
    expect(checkout.json().payUrl).toMatch(/\/pay\/order_TEST1$/);

    const bad = await t.app.inject({ method: 'POST', url: '/api/payments/confirm', payload: { orderId: 'order_TEST1', paymentId: 'pay_1', signature: 'wrong' } });
    expect(bad.statusCode).toBe(400);
    expect((await t.deps.db.query('SELECT plan FROM users WHERE id = $1', [user.userId])).rows[0].plan).toBe('free');

    const good = await t.app.inject({ method: 'POST', url: '/api/payments/confirm', payload: { orderId: 'order_TEST1', paymentId: 'pay_1', signature: sign(KEY_SECRET, 'order_TEST1|pay_1') } });
    expect(good.statusCode).toBe(200);
    const row = (await t.deps.db.query('SELECT plan, plan_until > now() + interval \'25 days\' AS long FROM users WHERE id = $1', [user.userId])).rows[0];
    expect(row.plan).toBe('pro');
    expect(row.long).toBe(true);

    // Confirming the same payment again does not add another period.
    await t.app.inject({ method: 'POST', url: '/api/payments/confirm', payload: { orderId: 'order_TEST1', paymentId: 'pay_1', signature: sign(KEY_SECRET, 'order_TEST1|pay_1') } });
    const again = (await t.deps.db.query('SELECT plan_until FROM users WHERE id = $1', [user.userId])).rows[0];
    expect(new Date(again.plan_until).getTime() - Date.now()).toBeLessThan(31 * 86_400_000);
  });

  it('activates from a webhook with a valid signature, and refuses one without', async () => {
    const user = await t.login('+919800000113', 'Payer');
    await t.app.inject({ method: 'POST', url: '/api/me/plan/checkout', headers: { cookie: user.cookie } });
    const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_9', order_id: 'order_TEST1' } } } });
    const refused = await t.app.inject({ method: 'POST', url: '/api/payments/razorpay/webhook', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'nope' }, payload: body });
    expect(refused.statusCode).toBe(400);
    const ok = await t.app.inject({ method: 'POST', url: '/api/payments/razorpay/webhook', headers: { 'content-type': 'application/json', 'x-razorpay-signature': sign(WEBHOOK, body) }, payload: body });
    expect(ok.statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT plan FROM users WHERE id = $1', [user.userId])).rows[0].plan).toBe('pro');
  });

  it('shows the payment page for an open order, and says so once it is paid', async () => {
    const user = await t.login('+919800000114', 'Payer');
    await t.app.inject({ method: 'POST', url: '/api/me/plan/checkout', headers: { cookie: user.cookie } });
    const open = await t.app.inject({ method: 'GET', url: '/pay/order_TEST1' });
    expect(open.statusCode).toBe(200);
    expect(open.body).toContain('checkout.razorpay.com/v1/checkout.js');
    await t.app.inject({ method: 'POST', url: '/api/payments/confirm', payload: { orderId: 'order_TEST1', paymentId: 'pay_2', signature: sign(KEY_SECRET, 'order_TEST1|pay_2') } });
    expect((await t.app.inject({ method: 'GET', url: '/pay/order_TEST1' })).body).toContain('You are a Host Pro member');
  });
});
