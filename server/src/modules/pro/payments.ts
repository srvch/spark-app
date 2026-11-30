import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { config } from '../../config';
import { checkoutSignatureOk, createOrder, paymentsConfigured, webhookSignatureOk } from '../../lib/razorpay';
import { PRO_PERIOD_DAYS } from './constants';

/**
 * Marks an order paid and gives Host Pro for one period. Only ever runs after a verified signature or webhook.
 * Safe to run twice: a second call for the same order changes nothing.
 */
export async function activatePro(deps: Deps, orderId: string, paymentId: string): Promise<{ userId: string; alreadyPaid: boolean }> {
  const { rows } = await deps.db.query(
    `UPDATE payments SET status = 'paid', payment_id = $2, paid_at = now()
     WHERE order_id = $1 AND status = 'created' RETURNING user_id`,
    [orderId, paymentId],
  );
  if (rows[0]) {
    await deps.db.query(
      `UPDATE users SET plan = 'pro', plan_until = GREATEST(COALESCE(plan_until, now()), now()) + ($2::int * interval '1 day')
       WHERE id = $1`,
      [rows[0].user_id, PRO_PERIOD_DAYS],
    );
    return { userId: rows[0].user_id, alreadyPaid: false };
  }
  const { rows: existing } = await deps.db.query('SELECT user_id FROM payments WHERE order_id = $1', [orderId]);
  if (!existing[0]) throw new AppError(404, 'not_found', 'This payment is not known');
  return { userId: existing[0].user_id, alreadyPaid: true };
}

const confirmSchema = z.object({
  orderId: z.string().min(1).max(80),
  paymentId: z.string().min(1).max(80),
  signature: z.string().min(1).max(200),
});

export function registerPaymentRoutes(app: FastifyInstance, deps: Deps): void {
  // Starts a Host Pro payment. Returns the page the phone opens to pay.
  app.post('/me/plan/checkout', { preHandler: requireAuth }, async (req) => {
    if (!paymentsConfigured()) throw new AppError(503, 'payments_unavailable', 'Payments are not set up yet');
    const order = await createOrder(config.proPricePaise, `pro-${req.userId.slice(0, 8)}-${Date.now()}`);
    await deps.db.query('INSERT INTO payments (order_id, user_id, amount) VALUES ($1, $2, $3)', [order.id, req.userId, order.amount]);
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    return { orderId: order.id, payUrl: `${origin}/pay/${order.id}` };
  });

  // Called by the payment page after Razorpay reports success. The signature proves the payment, so no sign-in is needed.
  app.post('/payments/confirm', async (req) => {
    const body = confirmSchema.parse(req.body);
    if (!paymentsConfigured()) throw new AppError(503, 'payments_unavailable', 'Payments are not set up yet');
    if (!checkoutSignatureOk(body.orderId, body.paymentId, body.signature)) {
      throw new AppError(400, 'bad_signature', 'That payment could not be verified');
    }
    await activatePro(deps, body.orderId, body.paymentId);
    return { ok: true };
  });

  // Razorpay's webhook, as a backup for a payment whose page closed early. Its body must be read raw to check the signature.
  app.register(async (sub) => {
    sub.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
      done(null, body);
    });
    sub.post('/payments/razorpay/webhook', async (req) => {
      const raw = typeof req.body === 'string' ? req.body : '';
      const signature = String(req.headers['x-razorpay-signature'] ?? '');
      if (!config.razorpayWebhookSecret || !webhookSignatureOk(raw, signature)) {
        throw new AppError(400, 'bad_signature', 'Webhook signature did not match');
      }
      const event = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } } } };
      const payment = event.payload?.payment?.entity;
      if (event.event === 'payment.captured' && payment?.id && payment.order_id) {
        await activatePro(deps, payment.order_id, payment.id);
      }
      return { ok: true };
    });
  });
}
