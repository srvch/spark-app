import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { config } from '../src/config';
import { reconcilePayments } from '../src/modules/pro/reconcile';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => {
  vi.unstubAllGlobals();
  return t.close();
});

describe('Payment reconciliation', () => {
  it('finishes an order Razorpay says was paid, and leaves unpaid ones alone', async () => {
    const savedId = config.razorpayKeyId;
    const savedSecret = config.razorpayKeySecret;
    (config as { razorpayKeyId: string }).razorpayKeyId = 'rzp_test_key';
    (config as { razorpayKeySecret: string }).razorpayKeySecret = 'secret';
    try {
      const user = await t.login('+919800001701', 'Payer');
      const paidOrder = 'order_paid_1';
      const unpaidOrder = 'order_unpaid_2';
      for (const id of [paidOrder, unpaidOrder]) {
        await t.deps.db.query(
          `INSERT INTO payments (order_id, user_id, amount, created_at) VALUES ($1, $2, 29900, now() - interval '1 hour')`,
          [id, user.userId],
        );
      }
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        if (url.includes(paidOrder)) return new Response(JSON.stringify({ items: [{ id: 'pay_1', status: 'captured' }] }), { status: 200 });
        return new Response(JSON.stringify({ items: [{ id: 'pay_2', status: 'failed' }] }), { status: 200 });
      }));

      expect(await reconcilePayments(t.deps)).toBe(1);
      const orders = await t.deps.db.query('SELECT order_id, status FROM payments ORDER BY order_id');
      expect(orders.rows).toEqual([
        { order_id: paidOrder, status: 'paid' },
        { order_id: unpaidOrder, status: 'created' },
      ]);
      const plan = await t.deps.db.query('SELECT plan FROM users WHERE id = $1', [user.userId]);
      expect(plan.rows[0].plan).toBe('pro');
    } finally {
      (config as { razorpayKeyId: string | undefined }).razorpayKeyId = savedId;
      (config as { razorpayKeySecret: string | undefined }).razorpayKeySecret = savedSecret;
    }
  });
});
