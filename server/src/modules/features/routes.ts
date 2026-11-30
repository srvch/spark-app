import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { config } from '../../config';

const HOURS = 3_600_000;
/** "On my way" can be sent from two hours before a Spark starts, until it ends. */
const ON_MY_WAY_LEAD_MS = 2 * HOURS;

// Calendar text: RFC 5545 escaping, and lines folded to 75 characters.
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
  return parts.join('\r\n');
}

/** One calendar file with every Spark a person is in. A cancelled Spark stays in the file, marked cancelled. */
export function buildCalendarFeed(
  sparks: { id: string; title: string; starts_at: string; ends_at: string; status: string; venue: string; area: string }[],
  now = new Date(),
): string {
  const events = sparks.flatMap((s) => [
    'BEGIN:VEVENT',
    `UID:${s.id}@spark`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(new Date(s.starts_at))}`,
    `DTEND:${stamp(new Date(s.ends_at))}`,
    `SUMMARY:${esc(s.title)}`,
    `LOCATION:${esc([s.venue, s.area].filter(Boolean).join(', '))}`,
    ...(s.status === 'cancelled' ? ['STATUS:CANCELLED'] : []),
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spark//Spark meetups//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR']
    .map(fold)
    .join('\r\n') + '\r\n';
}

/** The save, "on my way", repeat-subscription and calendar features. */
export function registerFeatureRoutes(app: FastifyInstance, deps: Deps): void {
  // What the viewer has done on a Spark, for the Spark screen. Members only see the count of "on my way".
  app.get('/sparks/:id/extras', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query(
      `SELECT s.series_id, s.access_needs,
         EXISTS (SELECT 1 FROM saved_sparks v WHERE v.spark_id = s.id AND v.user_id = $2) AS saved,
         (SELECT j.on_my_way_at IS NOT NULL FROM joins j WHERE j.spark_id = s.id AND j.user_id = $2 AND j.status = 'joined') AS my_on_way,
         (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined' AND j.on_my_way_at IS NOT NULL) AS on_way,
         EXISTS (SELECT 1 FROM series_subscriptions ss WHERE ss.series_id = s.series_id AND ss.user_id = $2) AS subscribed
       FROM sparks s WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    const r = rows[0];
    return {
      saved: r.saved,
      onMyWay: r.my_on_way === true,
      onMyWayCount: r.on_way,
      isSeries: r.series_id !== null,
      seriesSubscribed: r.subscribed,
      accessNeeds: r.access_needs ?? [],
    };
  });

  // "I'm here": only counts when the phone is at the venue, within 200 metres of it. Members only.
  const arriveSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
  app.post('/sparks/:id/arrive', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const p = arriveSchema.parse(req.body);
    const { rows } = await deps.db.query(
      `SELECT s.starts_at, s.ends_at, s.status, s.format,
         ST_Distance(s.exact_point, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography) AS metres
       FROM sparks s JOIN joins j ON j.spark_id = s.id AND j.user_id = $4 AND j.status = 'joined'
       WHERE s.id = $1`,
      [sparkId, p.lat, p.lng, req.userId],
    );
    const r = rows[0];
    if (!r) throw new AppError(403, 'not_member', 'Only people in this Spark can check in here');
    if (r.format === 'online') throw new AppError(422, 'online_spark', 'Online Sparks have no venue to check in at');
    const now = Date.now();
    if (r.status !== 'active' || now < new Date(r.starts_at).getTime() - 30 * 60_000 || now > new Date(r.ends_at).getTime()) {
      throw new AppError(422, 'checkin_closed', 'You can check in from 30 minutes before the start until the Spark ends');
    }
    if (Number(r.metres) > 200) throw new AppError(422, 'not_at_venue', 'You need to be at the venue to check in');
    await deps.db.query('UPDATE joins SET checked_in_at = COALESCE(checked_in_at, now()), updated_at = now() WHERE spark_id = $1 AND user_id = $2', [sparkId, req.userId]);
    return { arrived: true };
  });

  // Keep in touch after a Spark: connected once both people ask.
  const touchSchema = z.object({ userId: z.string().uuid() });
  app.post('/sparks/:id/keep-in-touch', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { userId } = touchSchema.parse(req.body);
    if (userId === req.userId) throw new AppError(422, 'invalid_touch', 'You cannot keep in touch with yourself');
    const { rows } = await deps.db.query(
      `SELECT
         EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = $1 AND j.user_id = $2 AND j.checked_in_at IS NOT NULL) AS me_came,
         EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = $1 AND j.user_id = $3 AND j.checked_in_at IS NOT NULL) AS them_came,
         EXISTS (SELECT 1 FROM sparks s WHERE s.id = $1 AND s.ends_at <= now()) AS ended`,
      [sparkId, req.userId, userId],
    );
    if (!rows[0].me_came || !rows[0].them_came) throw new AppError(403, 'not_attended', 'Only people who came can keep in touch');
    if (!rows[0].ended) throw new AppError(422, 'not_ended', 'You can keep in touch once the Spark has ended');
    await deps.db.query('INSERT INTO keep_in_touch (spark_id, from_id, to_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [sparkId, req.userId, userId]);
    const { rows: back } = await deps.db.query('SELECT 1 FROM keep_in_touch WHERE spark_id = $1 AND from_id = $2 AND to_id = $3', [sparkId, userId, req.userId]);
    return { status: back.length > 0 ? 'connected' : 'pending' };
  });

  app.post('/sparks/:id/on-my-way', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query(
      `UPDATE joins j SET on_my_way_at = now(), updated_at = now() FROM sparks s
       WHERE j.spark_id = s.id AND s.id = $1 AND j.user_id = $2 AND j.status = 'joined' AND j.user_id <> s.host_id
         AND s.status = 'active' AND s.starts_at - make_interval(secs => $3) <= now() AND s.ends_at > now()
       RETURNING j.on_my_way_at`,
      [sparkId, req.userId, ON_MY_WAY_LEAD_MS / 1000],
    );
    if (rows.length === 0) throw new AppError(422, 'not_now', 'You can say you are on your way from 2 hours before the Spark starts, until it ends');
    return { onMyWay: true };
  });

  app.delete('/sparks/:id/on-my-way', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('UPDATE joins SET on_my_way_at = NULL, updated_at = now() WHERE spark_id = $1 AND user_id = $2', [(req.params as { id: string }).id, req.userId]);
    return { onMyWay: false };
  });

  app.post('/sparks/:id/save', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rowCount } = await deps.db.query('SELECT 1 FROM sparks WHERE id = $1', [sparkId]);
    if (!rowCount) throw new AppError(404, 'not_found', 'Spark not found');
    await deps.db.query('INSERT INTO saved_sparks (user_id, spark_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.userId, sparkId]);
    return { saved: true };
  });

  app.delete('/sparks/:id/save', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('DELETE FROM saved_sparks WHERE user_id = $1 AND spark_id = $2', [req.userId, (req.params as { id: string }).id]);
    return { saved: false };
  });

  // Saved Sparks that have not ended yet, soonest first.
  app.get('/me/saved', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT s.id, s.title, s.category, s.area_label, s.starts_at, s.ends_at, s.status
       FROM saved_sparks v JOIN sparks s ON s.id = v.spark_id
       WHERE v.user_id = $1 AND s.ends_at > now() ORDER BY s.starts_at ASC LIMIT 100`,
      [req.userId],
    );
    return {
      items: rows.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        areaLabel: r.area_label,
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: new Date(r.ends_at).toISOString(),
        status: r.status,
      })),
    };
  });

  // Ask to hear when a repeating Spark is on again, even if you did not go to the last one.
  app.post('/sparks/:id/series/subscribe', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query('SELECT series_id FROM sparks WHERE id = $1', [sparkId]);
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (!rows[0].series_id) throw new AppError(422, 'not_repeating', 'This Spark does not repeat');
    await deps.db.query('INSERT INTO series_subscriptions (series_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [rows[0].series_id, req.userId]);
    return { subscribed: true };
  });

  app.delete('/sparks/:id/series/subscribe', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT series_id FROM sparks WHERE id = $1', [(req.params as { id: string }).id]);
    if (rows[0]?.series_id) await deps.db.query('DELETE FROM series_subscriptions WHERE series_id = $1 AND user_id = $2', [rows[0].series_id, req.userId]);
    return { subscribed: false };
  });

  // A private link a calendar app can subscribe to. It lists the Sparks you are in, and updates when they change.
  app.post('/me/calendar-link', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT calendar_token FROM users WHERE id = $1', [req.userId]);
    let token: string = rows[0]?.calendar_token;
    if (!token) {
      token = randomBytes(24).toString('hex');
      await deps.db.query('UPDATE users SET calendar_token = $2 WHERE id = $1', [req.userId, token]);
    }
    const origin = config.publicOrigin || `https://${(req.headers.host ?? 'localhost')}`;
    return { url: `${origin.replace(/^https?:\/\//, 'webcal://')}/api/calendar/${token}.ics` };
  });

  app.get('/calendar/:file', async (req, reply) => {
    const file = (req.params as { file: string }).file;
    const token = file.replace(/\.ics$/, '');
    if (!/^[0-9a-f]{48}$/.test(token)) throw new AppError(404, 'not_found', 'Calendar not found');
    const { rows: owner } = await deps.db.query('SELECT id FROM users WHERE calendar_token = $1 AND deleted_at IS NULL', [token]);
    if (!owner[0]) throw new AppError(404, 'not_found', 'Calendar not found');
    const { rows } = await deps.db.query(
      `SELECT s.id, s.title, s.starts_at, s.ends_at, s.status, s.venue_text AS venue, s.area_label AS area
       FROM joins j JOIN sparks s ON s.id = j.spark_id
       WHERE j.user_id = $1 AND j.status = 'joined' AND s.ends_at > now() - interval '1 day'
       ORDER BY s.starts_at LIMIT 200`,
      [owner[0].id],
    );
    reply.header('content-type', 'text/calendar; charset=utf-8').header('cache-control', 'private, max-age=900');
    return reply.send(buildCalendarFeed(rows.map((r) => ({ ...r, starts_at: r.starts_at, ends_at: r.ends_at }))));
  });
}
