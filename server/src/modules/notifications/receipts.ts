import type { Db } from '../../db';

const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
/** Expo's receipts are ready after a short wait, and kept for about a day. */
const CHECK_AFTER_MIN = 15;
const KEEP_HOURS = 24;

export async function storeTickets(db: Db, tickets: { id: string; token: string }[]): Promise<void> {
  for (const t of tickets) {
    await db.query('INSERT INTO push_tickets (id, token) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [t.id, t.token]);
  }
}

/**
 * Asks Expo how the accepted pushes went. A device Expo says is not registered any more is removed,
 * so it stops getting pushes. Tickets are forgotten once checked, or after a day.
 */
export async function checkPushReceipts(db: Db, now = new Date(), fetchFn: typeof fetch = fetch): Promise<number> {
  await db.query(`DELETE FROM push_tickets WHERE created_at < $1::timestamptz - make_interval(hours => $2)`, [now, KEEP_HOURS]);
  const { rows } = await db.query(
    `SELECT id, token FROM push_tickets WHERE created_at < $1::timestamptz - make_interval(mins => $2) LIMIT 300`,
    [now, CHECK_AFTER_MIN],
  );
  if (rows.length === 0) return 0;
  const tokenOf = new Map<string, string>(rows.map((r) => [r.id as string, r.token as string]));
  const res = await fetchFn(EXPO_RECEIPTS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ ids: rows.map((r) => r.id) }),
  });
  if (!res.ok) throw new Error(`expo receipts failed: ${res.status}`);
  const body = (await res.json()) as { data?: Record<string, { status: string; details?: { error?: string } }> };
  const dead: string[] = [];
  for (const [id, receipt] of Object.entries(body.data ?? {})) {
    if (receipt.status === 'error' && receipt.details?.error === 'DeviceNotRegistered' && tokenOf.has(id)) dead.push(tokenOf.get(id) as string);
  }
  if (dead.length > 0) await db.query('DELETE FROM device_tokens WHERE token = ANY($1::text[])', [dead]);
  // Checked tickets are done: the ones Expo reported on, and the ones it no longer has.
  await db.query('DELETE FROM push_tickets WHERE id = ANY($1::text[])', [rows.map((r) => r.id)]);
  return dead.length;
}
