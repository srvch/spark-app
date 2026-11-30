import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config';
import { AppError } from '../errors';

const API = 'https://api.razorpay.com/v1';

export const paymentsConfigured = (): boolean => Boolean(config.razorpayKeyId && config.razorpayKeySecret);

/** Creates a Razorpay order for an amount in paise. Razorpay's own API; the secret stays on the server. */
export async function createOrder(amountPaise: number, receipt: string): Promise<{ id: string; amount: number; currency: string }> {
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const res = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt }),
  });
  if (!res.ok) throw new AppError(502, 'payment_provider', 'Could not start the payment. Try again in a moment.');
  return (await res.json()) as { id: string; amount: number; currency: string };
}

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checkout signature: HMAC of "order_id|payment_id" with the key secret. */
export function checkoutSignatureOk(orderId: string, paymentId: string, signature: string): boolean {
  const expected = createHmac('sha256', config.razorpayKeySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return sameHex(expected, signature);
}

/** Webhook signature: HMAC of the raw request body with the webhook secret. */
export function webhookSignatureOk(rawBody: string, signature: string): boolean {
  const expected = createHmac('sha256', config.razorpayWebhookSecret).update(rawBody).digest('hex');
  return sameHex(expected, signature);
}

/** The payments Razorpay has for an order: used to finish an order whose confirmation never reached us. */
export async function orderPayments(orderId: string, fetchFn: typeof fetch = fetch): Promise<{ id: string; status: string }[]> {
  const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
  const res = await fetchFn(`${API}/orders/${encodeURIComponent(orderId)}/payments`, { headers: { authorization: `Basic ${auth}` } });
  if (!res.ok) throw new Error(`razorpay order payments failed: ${res.status}`);
  const body = (await res.json()) as { items?: { id: string; status: string }[] };
  return body.items ?? [];
}
