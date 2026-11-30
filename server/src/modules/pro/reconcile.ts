import type { Deps } from '../../deps';
import { paymentsConfigured, orderPayments } from '../../lib/razorpay';
import { activatePro } from './payments';

/**
 * Orders that were paid, but whose confirmation never reached us (the app closed, the network dropped),
 * are finished here. Razorpay is asked about each order that has been open for 30 minutes.
 * Returns how many orders became paid.
 */
export async function reconcilePayments(deps: Deps, now = new Date(), fetchFn: typeof fetch = fetch): Promise<number> {
  if (!paymentsConfigured()) return 0;
  const { rows } = await deps.db.query(
    `SELECT order_id FROM payments WHERE status = 'created'
       AND created_at < $1::timestamptz - interval '30 minutes' AND created_at > $1::timestamptz - interval '7 days'
     ORDER BY created_at LIMIT 100`,
    [now],
  );
  let done = 0;
  for (const r of rows) {
    const captured = (await orderPayments(r.order_id as string, fetchFn)).find((p) => p.status === 'captured');
    if (!captured) continue;
    await activatePro(deps, r.order_id as string, captured.id);
    done++;
  }
  return done;
}
