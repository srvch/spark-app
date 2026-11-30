import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { PLAN_LIMITS, currentPlan } from '../../lib/plans';
import { assertNotSuspended } from '../../lib/suspension';
import { withNotifications } from '../notifications/service';
import { access } from '../chat/service';
import { config } from '../../config';

const SHARE_GRACE_MS = 2 * 3_600_000;
const INVITE_COOLDOWN_S = 86_400;

// Three suggested first messages per category. The app shows them in a new chat.
const ICEBREAKERS: Record<string, string[]> = {
  study: ['What are you working on this week?', 'Quiet room or chatty room, what do you prefer?', 'What are you hoping to finish today?'],
  fitness: ['What is your usual warm-up?', 'Have you done this kind of session before?', 'Any injuries I should know about before we start?'],
  cowork: ['What are you working on today?', 'Coffee first, or straight to work?', 'Do you prefer calls or quiet focus?'],
  hobby: ['How long have you been doing this?', 'What got you started?', 'Anything you would like to try today?'],
  gaming: ['What are you playing these days?', 'Casual or competitive tonight?', 'Do you have a favourite game we could try?'],
  volunteer: ['What drew you to this cause?', 'Have you volunteered before?', 'Any skills you would like to use today?'],
};

/** "I'm interested" signals, the host's list and invites, sharing plans with a friend, and icebreakers. */
export function registerEngageRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/sparks/:id/interest', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    await assertNotSuspended(deps.db, req.userId);
    const { rows } = await deps.db.query(
      `SELECT s.host_id, s.status, s.ends_at,
         (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $2) AS my_join
       FROM sparks s WHERE s.id = $1`,
      [sparkId, req.userId],
    );
    const s = rows[0];
    if (!s) throw new AppError(404, 'not_found', 'Spark not found');
    if (s.host_id === req.userId) throw new AppError(409, 'own_spark', 'This is your Spark');
    if (s.my_join === 'joined') throw new AppError(409, 'already_going', 'You are already going to this Spark');
    if (s.status !== 'active' || new Date(s.ends_at).getTime() <= Date.now()) {
      throw new AppError(409, 'spark_not_active', 'This Spark is no longer open');
    }
    const plan = await currentPlan(deps.db, req.userId);
    const { rows: today } = await deps.db.query(
      `SELECT count(*)::int AS n FROM interests WHERE user_id = $1 AND created_at > now() - interval '24 hours'
         AND NOT (spark_id = $2)`,
      [req.userId, sparkId],
    );
    if (today[0].n >= PLAN_LIMITS[plan].interestsPerDay) {
      throw new AppError(429, 'interest_limit', `You can show interest in up to ${PLAN_LIMITS[plan].interestsPerDay} Sparks a day`);
    }
    await deps.db.query('INSERT INTO interests (spark_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [sparkId, req.userId]);
    return { interested: true };
  });

  // Taking it back. Also used by Rewind.
  app.delete('/sparks/:id/interest', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    await deps.db.query('DELETE FROM interests WHERE spark_id = $1 AND user_id = $2', [sparkId, req.userId]);
    return { interested: false };
  });

  // Who is interested, for the host. Hides anyone blocked either way.
  app.get('/sparks/:id/interested', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows: spark } = await deps.db.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
    if (!spark[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can see who is interested');
    const { rows } = await deps.db.query(
      `SELECT i.user_id, u.display_name, i.created_at, (u.phone IS NOT NULL AND NOT u.is_guest) AS verified
       FROM interests i JOIN users u ON u.id = i.user_id
       WHERE i.spark_id = $1
         AND NOT EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = i.spark_id AND j.user_id = i.user_id AND j.status = 'joined')
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2 AND b.blocked_id = i.user_id) OR (b.blocker_id = i.user_id AND b.blocked_id = $2))
       ORDER BY i.created_at ASC LIMIT 100`,
      [sparkId, req.userId],
    );
    return {
      interested: rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, verified: r.verified, createdAt: new Date(r.created_at).toISOString() })),
    };
  });

  // The host invites someone who showed interest. They get a notification; they still choose to join.
  app.post('/sparks/:id/interested/:userId/invite', { preHandler: requireAuth }, async (req) => {
    const p = req.params as { id: string; userId: string };
    const { rows: spark } = await deps.db.query('SELECT host_id, title FROM sparks WHERE id = $1', [p.id]);
    if (!spark[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can invite');
    const { rows: wanted } = await deps.db.query('SELECT 1 FROM interests WHERE spark_id = $1 AND user_id = $2', [p.id, p.userId]);
    if (wanted.length === 0) throw new AppError(404, 'not_found', 'That person has not shown interest');
    const first = await deps.redis.set(`invite:${p.id}:${p.userId}`, '1', 'EX', INVITE_COOLDOWN_S, 'NX');
    if (first !== 'OK') throw new AppError(429, 'already_invited', 'You already invited this person today');
    await withNotifications(deps, async (_c, notify) => {
      notify({ userId: p.userId, type: 'spark_invite', sparkId: p.id, sparkTitle: spark[0].title });
    });
    return { invited: true };
  });

  // The Spark's public link and a QR code for it, made each time a member shares the Spark.
  // The link is the same one the public page serves, so scanning the code opens the same page.
  app.get('/sparks/:id/share-qr', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query("SELECT 1 FROM sparks WHERE id = $1 AND status = 'active'", [sparkId]);
    if (!rows[0]) throw new AppError(404, 'not_found', 'This Spark is not open to share');
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    const link = `${origin}/s/${sparkId}`;
    const qr = await QRCode.toDataURL(link, { width: 512, margin: 2 });
    return { link, qr };
  });

  // Share my plans: a link a friend can open to see the Spark, the time and the place.
  app.post('/sparks/:id/share', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const a = await access(deps, req.userId, sparkId).catch(() => null);
    if (!a) throw new AppError(403, 'not_member', 'Join this Spark to share your plans');
    const { rows } = await deps.db.query('SELECT ends_at FROM sparks WHERE id = $1', [sparkId]);
    const expiresAt = new Date(new Date(rows[0].ends_at).getTime() + SHARE_GRACE_MS);
    const token = randomBytes(16).toString('hex');
    await deps.db.query('INSERT INTO plan_shares (token, user_id, spark_id, expires_at) VALUES ($1, $2, $3, $4)', [token, req.userId, sparkId, expiresAt]);
    return { token, path: `/plan/${token}`, expiresAt: expiresAt.toISOString() };
  });

  // Opened by the friend. No sign-in needed; the link is the permission, and it expires after the Spark ends.
  app.get('/plan-shares/:token', async (req) => {
    const token = (req.params as { token: string }).token;
    const { rows } = await deps.db.query(
      `SELECT p.expires_at, p.user_id AS sharer_id, u.display_name AS sharer_name,
         s.title, s.starts_at, s.ends_at, s.area_label, s.venue_text, s.status, h.display_name AS host_name
       FROM plan_shares p
       JOIN sparks s ON s.id = p.spark_id
       JOIN users u ON u.id = p.user_id
       JOIN users h ON h.id = s.host_id
       WHERE p.token = $1`,
      [token],
    );
    const r = rows[0];
    if (!r || !/^[0-9a-f]{32}$/.test(token)) throw new AppError(404, 'not_found', 'This link is not valid');
    if (new Date(r.expires_at).getTime() <= Date.now()) throw new AppError(410, 'link_expired', 'This plan has ended');
    return {
      title: r.title,
      startsAt: new Date(r.starts_at).toISOString(),
      endsAt: new Date(r.ends_at).toISOString(),
      areaLabel: r.area_label,
      venueText: r.venue_text,
      hostName: r.host_name,
      sharedBy: r.sharer_name,
      cancelled: r.status !== 'active',
    };
  });

  // Suggested first messages for a Spark's chat. Members only.
  app.get('/sparks/:id/icebreakers', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    await access(deps, req.userId, sparkId);
    const { rows } = await deps.db.query('SELECT category FROM sparks WHERE id = $1', [sparkId]);
    return { suggestions: ICEBREAKERS[rows[0].category] ?? ICEBREAKERS.hobby };
  });
}
