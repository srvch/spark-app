import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { config } from '../../config';
import { paymentsConfigured } from '../../lib/razorpay';

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

function shell(title: string, body: string, script = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Spark</title>
<style>
body{margin:0;font-family:-apple-system,Inter,"Helvetica Neue",Arial,sans-serif;background:#F4F6F3;color:#0E1714;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
.card{max-width:380px;width:100%;background:#fff;border-radius:22px;padding:28px;text-align:center;box-shadow:0 2px 6px rgba(14,23,20,.08)}
h1{font-size:22px;margin:0 0 10px}p{color:#6B7A72;font-size:15px;line-height:1.5}
button{margin-top:16px;height:50px;width:100%;border:0;border-radius:16px;background:#0E8C6A;color:#fff;font-size:16px;font-weight:700}
</style></head><body><div class="card">${body}</div>${script}</body></html>`;
}

/**
 * The page the phone opens to pay for Host Pro. Razorpay's checkout runs on it.
 * When Razorpay reports success, the page sends the signature to the server, which checks it before giving Host Pro.
 */
export function registerPaymentPage(app: FastifyInstance, deps: Deps): void {
  app.get('/pay/:orderId', async (req, reply) => {
    const orderId = (req.params as { orderId: string }).orderId;
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store');
    const { rows } = await deps.db.query('SELECT amount, status FROM payments WHERE order_id = $1', [orderId]);
    const order = rows[0];
    if (!order) {
      return reply.status(404).send(shell('Not found', '<h1>This payment link is not valid</h1><p>Go back to Spark and start again.</p>'));
    }
    if (order.status === 'paid') {
      return shell('Host Pro', '<h1>You are a Host Pro member</h1><p>You can close this page and go back to Spark.</p>');
    }
    if (!paymentsConfigured()) {
      return shell('Payments', '<h1>Payments are not set up yet</h1><p>Go back to Spark.</p>');
    }
    const data = JSON.stringify({ key: config.razorpayKeyId, orderId, amount: order.amount, name: 'Spark', description: 'Host Pro, 30 days' }).replace(/</g, '\\u003c');
    const body = `<h1>Host Pro</h1><p>₹${esc(order.amount / 100)} for 30 days</p><button id="pay">Pay now</button><p id="msg"></p>`;
    const script = `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
const d = ${data};
const msg = document.getElementById('msg');
function done(text) { document.querySelector('.card').innerHTML = '<h1>' + text + '</h1><p>You can close this page and go back to Spark.</p>'; }
function open() {
  const rzp = new Razorpay({
    key: d.key, amount: d.amount, currency: 'INR', name: d.name, description: d.description, order_id: d.orderId,
    handler: async (r) => {
      msg.textContent = 'Confirming your payment…';
      const res = await fetch('/api/payments/confirm', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }) });
      done(res.ok ? 'You are a Host Pro member' : 'We could not confirm the payment. Contact support with this order: ' + d.orderId);
    },
  });
  rzp.open();
}
document.getElementById('pay').addEventListener('click', open);
</script>`;
    return shell('Host Pro', body, script);
  });
}
