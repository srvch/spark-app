import { limitAction } from '../../lib/ratelimit';
import { assertDateOfBirth, profileComplete } from '../../lib/profile';
const FREE_SLOTS_LIST = ['mon','tue','wed','thu','fri','sat','sun'].flatMap((d) => ['morning','afternoon','evening'].map((p) => `${d}-${p}`));
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { config } from '../../config';
import { ConsoleSms } from '../../lib/sms';
import { isValidTimeZone } from '../../lib/quietHours';
import { SESSION_COOKIE, requireAuth, signSession } from '../../lib/auth';
import type { Deps } from '../../deps';
import { checkOtp, consumeOtp, requestOtp } from './otp';
import { audit, track } from '../../lib/telemetry';
import { CATEGORIES } from '../sparks/schema';
import { PROMPT_KEYS } from '../../lib/prompts';
import { badgesFor } from '../../lib/badges';
import { planFor } from '../../lib/plans';

const requestSchema = z.object({ phone: z.string() });
const verifySchema = z.object({
  phone: z.string(),
  code: z.string(),
  displayName: z.string().trim().min(1).max(40).optional(),
});
const patchSchema = z
  .object({
    displayName: z.string().trim().min(1).max(40),
    notifyReminders: z.boolean(),
    notifyChat: z.boolean(),
    notifyFollows: z.boolean(),
    bio: z.string().trim().max(160),
    quietHours: z.boolean(),
    notifySparkUpdates: z.boolean(),
    notifyInvites: z.boolean(),
    freeSlots: z.array(z.string().max(20)).max(21),
    timezone: z.string().max(64).refine(isValidTimeZone, { message: 'Unknown time zone' }),
    onboarded: z.literal(true),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    gender: z.enum(['man', 'woman', 'non_binary', 'prefer_not']),
    acceptTerms: z.literal(true),
    avatar: z.union([z.null(), z.string().max(300_000).regex(/^data:image\/(jpeg|png);base64,/)]),
    interests: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length),
    prompts: z.array(z.object({ key: z.enum(PROMPT_KEYS), answer: z.string().trim().min(1).max(140) })).max(3),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export interface AuthRouteOptions {
  exposeDevOtp?: boolean;
  allowGuests?: boolean;
}

const GUESTS_PER_HOUR_PER_IP = 10;

export function registerAuthRoutes(app: FastifyInstance, deps: Deps, opts: AuthRouteOptions = {}): void {
  const exposeDevOtp = opts.exposeDevOtp ?? (config.isDevLike && config.smsDriver === 'console');
  const allowGuests = opts.allowGuests ?? config.allowGuests;

  const startSession = (reply: FastifyReply, userId: string) =>
    reply.setCookie(SESSION_COOKIE, signSession(userId), {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
      path: '/',
      maxAge: 30 * 24 * 3600,
    });

  app.post('/auth/otp/request', async (req) => {
    const { phone } = requestSchema.parse(req.body);
    await requestOtp(deps, phone, req.ip);
    return { ok: true };
  });

  app.post('/auth/otp/verify', async (req, reply) => {
    // Guessing codes across many numbers from one address is refused, not only guessing one number.
    await limitAction(deps, `rl:otp-verify:${req.ip}`, 60, 3600);
    const { phone, code, displayName } = verifySchema.parse(req.body);
    await checkOtp(deps, phone, code);

    const existing = await deps.db.query('SELECT id, display_name, deleted_at FROM users WHERE phone = $1', [phone]);
    if (!existing.rows[0] && !displayName) {
      throw new AppError(400, 'name_required', 'Choose a display name to continue');
    }
    await consumeOtp(deps, phone);

    let userId: string;
    if (existing.rows[0]) {
      userId = existing.rows[0].id;
      // Signing in again within 30 days of deleting brings the account back.
      if (existing.rows[0].deleted_at) {
        await deps.db.query('UPDATE users SET deleted_at = NULL WHERE id = $1', [userId]);
      }
      if (displayName && !existing.rows[0].display_name) {
        await deps.db.query('UPDATE users SET display_name = $1 WHERE id = $2', [displayName, userId]);
      }
    } else {
      const created = await deps.db.query(
        'INSERT INTO users (phone, display_name) VALUES ($1, $2) RETURNING id',
        [phone, displayName],
      );
      userId = created.rows[0].id;
      await track(deps.db, 'signup', userId);
    }

    startSession(reply, userId);
    // The mobile app keeps this token and sends it as "Authorization: Bearer ...". The web app uses the cookie.
    return { userId, token: signSession(userId) };
  });

  app.post('/auth/guest', async (req, reply) => {
    if (!allowGuests) throw new AppError(404, 'not_found', 'Guest mode is not available');
    const key = `guest:rl:ip:${req.ip}`;
    const res = await deps.redis.multi().incr(key).expire(key, 3600, 'NX').exec();
    if (Number(res?.[0]?.[1] ?? 0) > GUESTS_PER_HOUR_PER_IP) {
      throw new AppError(429, 'rate_limited', 'Too many guest sessions from this network. Try again later.');
    }
    // A device that was a guest before gets its old guest account back, instead of a new one every time.
    const deviceId = typeof (req.body as { deviceId?: unknown } | undefined)?.deviceId === 'string'
      ? ((req.body as { deviceId: string }).deviceId.trim())
      : '';
    const validDevice = deviceId.length >= 8 && deviceId.length <= 100 ? deviceId : null;
    if (validDevice) {
      const back = await deps.db.query('SELECT id FROM users WHERE is_guest AND deleted_at IS NULL AND guest_device = $1', [validDevice]);
      if (back.rows[0]) {
        const existing = back.rows[0].id as string;
        startSession(reply, existing);
        return { userId: existing, token: signSession(existing) };
      }
    }
    const name = `Guest ${1000 + Math.floor(Math.random() * 9000)}`;
    const created = await deps.db.query(
      'INSERT INTO users (phone, display_name, is_guest, guest_device) VALUES (NULL, $1, true, $2) RETURNING id',
      [name, validDevice],
    );
    const userId = created.rows[0].id as string;
    await track(deps.db, 'guest_signup', userId);
    startSession(reply, userId);
    // The mobile app keeps this token and sends it as "Authorization: Bearer ...". The web app uses the cookie.
    return { userId, token: signSession(userId) };
  });

  app.post('/auth/logout', { preHandler: requireAuth }, async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/me', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT id, notify_spark_updates, notify_invites, free_slots, to_char(date_of_birth, \'YYYY-MM-DD\') AS dob, terms_accepted_at IS NOT NULL AS terms, gender, phone, display_name, is_guest, notify_reminders, notify_chat, notify_follows, bio, suspended_at, onboarded_at, quiet_hours, timezone, avatar, deleted_at, interests, prompts, plan, plan_until FROM users WHERE id = $1', [req.userId]);
    if (!rows[0] || rows[0].deleted_at) throw new AppError(401, 'unauthenticated', 'Sign in required');
    return {
      userId: rows[0].id,
      phone: rows[0].phone,
      displayName: rows[0].display_name,
      isGuest: rows[0].is_guest,
      notifyReminders: rows[0].notify_reminders,
      notifyChat: rows[0].notify_chat,
      notifyFollows: rows[0].notify_follows,
      notifySparkUpdates: rows[0].notify_spark_updates,
      notifyInvites: rows[0].notify_invites,
      freeSlots: rows[0].free_slots ?? [],
      bio: rows[0].bio,
      avatar: rows[0].avatar,
      dateOfBirth: rows[0].dob,
      gender: rows[0].gender,
      termsAccepted: rows[0].terms,
      profileComplete: profileComplete({ dob: rows[0].dob, termsAccepted: rows[0].terms }),
      interests: rows[0].interests ?? [],
      prompts: rows[0].prompts ?? [],
      plan: planFor(rows[0]),
      quietHours: rows[0].quiet_hours,
      timezone: rows[0].timezone,
      suspended: rows[0].suspended_at !== null,
      onboarded: rows[0].onboarded_at !== null,
      isAdmin: rows[0].phone !== null && config.adminPhones.includes(rows[0].phone),
    };
  });

  // Deletes the account: personal details are removed, Sparks they host are cancelled, and the sign-in ends.
  app.delete('/me', { preHandler: requireAuth }, async (req, reply) => {
    await deps.db.query(`UPDATE sparks SET status = 'cancelled' WHERE host_id = $1 AND status = 'active' AND ends_at > now()`, [req.userId]);
    await deps.db.query('DELETE FROM push_subscriptions WHERE user_id = $1', [req.userId]);
    await deps.db.query('DELETE FROM notifications WHERE user_id = $1', [req.userId]);
    // The phone number stays for 30 days, so signing in again restores the account. After that it is freed.
    await deps.db.query(
      `UPDATE users SET display_name = NULL, bio = '', avatar = NULL,
         notify_reminders = false, notify_chat = false, notify_follows = false, deleted_at = now()
       WHERE id = $1`,
      [req.userId],
    );
    await audit(deps.db, req.userId, 'account_deleted', { type: 'user', id: req.userId });
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/me/stats', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT u.created_at AS member_since,
         (SELECT count(*)::int FROM sparks s WHERE s.host_id = u.id AND s.status <> 'cancelled') AS hosted,
         (SELECT count(*)::int FROM joins j JOIN sparks s ON s.id = j.spark_id
            WHERE j.user_id = u.id AND j.status = 'joined' AND s.host_id <> u.id AND s.status <> 'cancelled') AS joined,
         (SELECT count(*)::int FROM joins j JOIN sparks s ON s.id = j.spark_id
            WHERE j.user_id = u.id AND j.status = 'joined' AND j.checked_in_at IS NOT NULL) AS checked_in,
         (SELECT count(*)::int FROM joins j JOIN sparks s ON s.id = j.spark_id
            WHERE j.user_id = u.id AND j.no_show_at IS NOT NULL AND s.ends_at <= now()) AS no_shows,
         (SELECT count(*)::int FROM sparks s WHERE s.status = 'active' AND s.starts_at > now() AND (s.host_id = u.id OR EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = s.id AND j.user_id = u.id AND j.status = 'joined'))) AS upcoming
       FROM users u WHERE u.id = $1`,
      [req.userId],
    );
    if (!rows[0]) throw new AppError(401, 'unauthenticated', 'Sign in required');
    return {
      hosted: rows[0].hosted,
      joined: rows[0].joined,
      checkedIn: rows[0].checked_in,
      badges: badgesFor({ joined: rows[0].joined, hosted: rows[0].hosted, checkedIn: rows[0].checked_in, noShows: rows[0].no_shows }),
      upcoming: rows[0].upcoming,
      memberSince: new Date(rows[0].member_since).toISOString(),
    };
  });

  app.patch('/me', { preHandler: requireAuth }, async (req) => {
    const p = patchSchema.parse(req.body);
    if (p.dateOfBirth !== undefined) assertDateOfBirth(p.dateOfBirth);
    if (p.freeSlots !== undefined) {
      const allowed = new Set(FREE_SLOTS_LIST);
      if (p.freeSlots.some((x) => !allowed.has(x))) throw new AppError(422, 'invalid_slot', 'Pick days and parts of the day from the list');
      await deps.db.query('UPDATE users SET free_slots = $2 WHERE id = $1', [req.userId, p.freeSlots]);
    }
    await deps.db.query(
      `UPDATE users SET
         display_name = COALESCE($2, display_name),
         notify_reminders = COALESCE($3, notify_reminders),
         notify_chat = COALESCE($4, notify_chat),
         notify_follows = COALESCE($6, notify_follows),
         bio = COALESCE($7, bio),
         quiet_hours = COALESCE($8, quiet_hours),
         timezone = COALESCE($9, timezone),
         onboarded_at = CASE WHEN $5::boolean THEN COALESCE(onboarded_at, now()) ELSE onboarded_at END,
         avatar = CASE WHEN $10::boolean THEN $11 ELSE avatar END,
         interests = COALESCE($12::text[], interests),
         prompts = COALESCE($13::jsonb, prompts)
       WHERE id = $1`,
      [req.userId, p.displayName ?? null, p.notifyReminders ?? null, p.notifyChat ?? null, p.onboarded === true, p.notifyFollows ?? null, p.bio ?? null, p.quietHours ?? null, p.timezone ?? null, p.avatar !== undefined, p.avatar ?? null, p.interests ?? null, p.prompts ? JSON.stringify(p.prompts) : null],
    );
    await deps.db.query(
      `UPDATE users SET notify_spark_updates = COALESCE($2, notify_spark_updates), notify_invites = COALESCE($3, notify_invites) WHERE id = $1`,
      [req.userId, p.notifySparkUpdates ?? null, p.notifyInvites ?? null],
    );
    await deps.db.query(
      `UPDATE users SET date_of_birth = COALESCE($2::date, date_of_birth), gender = COALESCE($3, gender),
         terms_accepted_at = CASE WHEN $4::boolean THEN COALESCE(terms_accepted_at, now()) ELSE terms_accepted_at END
       WHERE id = $1`,
      [req.userId, p.dateOfBirth ?? null, p.gender ?? null, p.acceptTerms === true],
    );
    const { rows } = await deps.db.query('SELECT display_name, notify_reminders, notify_chat, notify_follows, bio, quiet_hours, timezone, onboarded_at, interests, prompts FROM users WHERE id = $1', [req.userId]);
    return {
      quietHours: rows[0].quiet_hours,
      timezone: rows[0].timezone,
      displayName: rows[0].display_name,
      notifyReminders: rows[0].notify_reminders,
      notifyChat: rows[0].notify_chat,
      notifyFollows: rows[0].notify_follows,
      bio: rows[0].bio,
      interests: rows[0].interests ?? [],
      prompts: rows[0].prompts ?? [],
      onboarded: rows[0].onboarded_at !== null,
    };
  });

  if (exposeDevOtp && deps.sms instanceof ConsoleSms) {
    const sms = deps.sms;
    app.get('/dev/otp/:phone', async (req) => ({ code: sms.lastCode((req.params as { phone: string }).phone) }));
  }
}
