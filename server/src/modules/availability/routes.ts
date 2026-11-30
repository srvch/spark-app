import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { config } from '../../config';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const PARTS = ['morning', 'afternoon', 'evening'] as const;
export const FREE_SLOTS = DAYS.flatMap((d) => PARTS.map((p) => `${d}-${p}`));

const HOUR_MS = 3_600_000;

/** Free time, and sharing your location with a friend during a Spark. */
export function registerAvailabilityRoutes(app: FastifyInstance, deps: Deps): void {
  // Sparks near you that start when you are usually free, soonest first.
  app.get('/me/free-time-sparks', { preHandler: requireAuth }, async (req) => {
    const q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), radiusM: z.coerce.number().min(100).max(50_000).default(5000) }).parse(req.query);
    const { rows } = await deps.db.query(
      `WITH me AS (SELECT free_slots FROM users WHERE id = $1)
       SELECT s.id, s.title, s.category, s.area_label, s.starts_at, s.ends_at, s.capacity,
         (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined,
         ST_Distance(s.fuzzed_point, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography)::int AS distance_m,
         lower(to_char(s.starts_at AT TIME ZONE 'Asia/Kolkata', 'Dy')) || '-' ||
           CASE WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 6 AND 11 THEN 'morning'
                WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 12 AND 16 THEN 'afternoon'
                WHEN extract(hour FROM s.starts_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 17 AND 23 THEN 'evening'
                ELSE 'late' END AS slot
       FROM sparks s
       WHERE s.status = 'active' AND s.starts_at > now() AND s.audience IN ('everyone')
         AND ST_DWithin(s.fuzzed_point, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, $4)
       ORDER BY s.starts_at ASC LIMIT 200`,
      [req.userId, q.lat, q.lng, q.radiusM],
    );
    const { rows: me } = await deps.db.query('SELECT free_slots FROM users WHERE id = $1', [req.userId]);
    const slots = new Set<string>(me[0]?.free_slots ?? []);
    const items = rows
      .filter((r) => slots.has(r.slot))
      .slice(0, 20)
      .map((r) => ({
        id: r.id, title: r.title, category: r.category, areaLabel: r.area_label,
        startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
        spotsLeft: Math.max(0, r.capacity - r.joined), distanceM: r.distance_m,
      }));
    return { items, hasSlots: slots.size > 0 };
  });

  // Live location for a friend, from two hours before a Spark until an hour after it ends.
  app.post('/sparks/:id/safety-share', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query(
      `SELECT s.starts_at, s.ends_at, s.format, j.status
       FROM sparks s LEFT JOIN joins j ON j.spark_id = s.id AND j.user_id = $2 WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (rows[0].status !== 'joined') throw new AppError(403, 'not_member', 'Only people in this Spark can share their location');
    if (rows[0].format === 'online') throw new AppError(422, 'online_spark', 'Online Sparks have no place to share a location from');
    const now = Date.now();
    if (now < new Date(rows[0].starts_at).getTime() - 2 * HOUR_MS || now > new Date(rows[0].ends_at).getTime() + HOUR_MS) {
      throw new AppError(422, 'not_now', 'You can share your location from two hours before the Spark until an hour after it ends');
    }
    const token = randomBytes(24).toString('hex');
    const expiresAt = new Date(new Date(rows[0].ends_at).getTime() + HOUR_MS);
    await deps.db.query('INSERT INTO safety_shares (token, user_id, spark_id, expires_at) VALUES ($1, $2, $3, $4)', [token, req.userId, sparkId, expiresAt]);
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    return { token, url: `${origin}/safe/${token}`, expiresAt: expiresAt.toISOString() };
  });

  const locationSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
  app.post('/safety-shares/:token/location', { preHandler: requireAuth }, async (req) => {
    const token = (req.params as { token: string }).token;
    const p = locationSchema.parse(req.body);
    const { rows } = await deps.db.query('SELECT user_id, expires_at, stopped_at FROM safety_shares WHERE token = $1', [token]);
    const r = rows[0];
    if (!r || r.user_id !== req.userId) throw new AppError(404, 'not_found', 'Share not found');
    if (r.stopped_at || new Date(r.expires_at).getTime() <= Date.now()) throw new AppError(410, 'share_ended', 'This share has ended');
    await deps.db.query('UPDATE safety_shares SET lat = $2, lng = $3, updated_at = now() WHERE token = $1', [token, p.lat, p.lng]);
    return { ok: true };
  });

  app.post('/safety-shares/:token/stop', { preHandler: requireAuth }, async (req) => {
    const token = (req.params as { token: string }).token;
    await deps.db.query('UPDATE safety_shares SET stopped_at = now() WHERE token = $1 AND user_id = $2', [token, req.userId]);
    return { ok: true };
  });
}

/** The page a friend opens. Shows where the person was last, and that the share stops when the Spark is over. */
export function registerSafetyPage(app: FastifyInstance, deps: Deps): void {
  app.get('/safe/:token', async (req, reply) => {
    const token = (req.params as { token: string }).token;
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store');
    const { rows } = await deps.db.query(
      `SELECT u.display_name, s.title, s.area_label, s.starts_at, ss.lat, ss.lng, ss.updated_at, ss.expires_at, ss.stopped_at
       FROM safety_shares ss JOIN users u ON u.id = ss.user_id JOIN sparks s ON s.id = ss.spark_id WHERE ss.token = $1`,
      [token],
    );
    const r = rows[0];
    if (!r || !/^[0-9a-f]{48}$/.test(token)) return reply.status(404).send(page('Not found', '<h1>This link is not valid</h1>'));
    const over = r.stopped_at || new Date(r.expires_at).getTime() <= Date.now();
    const name = esc(r.display_name ?? 'Your friend');
    const where = r.lat !== null && r.lng !== null
      ? `<p><strong>Last location</strong> · ${r.updated_at ? esc(new Date(r.updated_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })) : ''}</p>
         <a class="btn" href="https://www.google.com/maps?q=${Number(r.lat)},${Number(r.lng)}">Open in Maps</a>`
      : '<p>No location yet.</p>';
    const body = `<p class="kicker">Safety share</p><h1>${name} is going to ${esc(r.title)}</h1>
      <p class="muted">${esc(r.area_label)}</p>
      ${over ? '<p class="muted">This share has ended.</p>' : where + '<p class="muted">Refresh this page to see the latest location. The share ends when the Spark is over.</p>'}`;
    return page(`${name} · Safety share`, body);
  });
}

function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;font-family:-apple-system,Inter,"Helvetica Neue",Arial,sans-serif;background:#F4F6F3;color:#0E1714;padding:24px 16px}
.card{max-width:420px;margin:0 auto;background:#fff;border-radius:22px;padding:24px}.kicker{font-size:12px;font-weight:700;color:#0E8C6A;text-transform:uppercase;margin:0}
h1{font-size:24px;letter-spacing:-.4px;margin:8px 0 12px}.muted{color:#6B7A72;font-size:14px}
.btn{display:block;text-align:center;background:#0E8C6A;color:#fff;text-decoration:none;font-weight:700;padding:14px;border-radius:16px;margin-top:12px}</style></head>
<body><div class="card">${body}</div></body></html>`;
}
