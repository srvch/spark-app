import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { config } from '../src/config';
import { createPool } from '../src/db';
import { createRedis } from '../src/redis';
import { ConsoleSms } from '../src/lib/sms';
import { FakePush } from '../src/lib/push';
import { StaticGeocoder } from '../src/lib/geocoder';
import type { Deps } from '../src/deps';
import type { Db } from '../src/db';

export interface TestCtx {
  app: FastifyInstance;
  deps: Deps;
  sms: ConsoleSms;
  push: FakePush;
  login(phone: string, name?: string): Promise<{ cookie: string; userId: string }>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function buildTestApp(): Promise<TestCtx> {
  const sms = new ConsoleSms();
  const push = new FakePush();
  const deps: Deps = { db: createPool(config.databaseUrl), redis: createRedis(config.redisUrl), sms, push, geocoder: new StaticGeocoder() };
  const app = await buildApp(deps);

  return {
    app,
    deps,
    sms,
    push,
    async login(phone, name = 'Test User') {
      await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone } });
      const code = sms.lastCode(phone);
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/verify',
        payload: { phone, code, displayName: name },
      });
      if (res.statusCode !== 200) throw new Error(`login failed: ${res.body}`);
      // Quiet hours depend on the real clock; tests that expect pushes turn them off (quiet-hours tests set their own).
      await deps.db.query('UPDATE users SET quiet_hours = false WHERE id = $1', [res.json().userId]);
      // A complete profile by default: an adult, terms accepted, and a photo. Tests of the rules clear these.
      await deps.db.query("UPDATE users SET date_of_birth = '1995-01-01', terms_accepted_at = now(), avatar = 'data:image/png;base64,AAAA' WHERE id = $1", [res.json().userId]);
      const setCookie = res.headers['set-cookie'];
      const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
      const cookie = raw.split(';')[0];
      return { cookie, userId: res.json().userId };
    },
    async reset() {
      await deps.db.query(
        'TRUNCATE reports, blocks, push_subscriptions, push_tickets, notifications, joins, sparks, feedback, payments, users RESTART IDENTITY CASCADE',
      );
      await deps.redis.flushdb();
      push.sent = [];
      push.failWith = undefined;
    },
    async close() {
      await app.close();
      await deps.db.end();
      deps.redis.disconnect();
    },
  };
}

export interface RawSpark {
  hostId: string;
  title?: string;
  category?: string;
  lat?: number;
  lng?: number;
  startsAt?: Date;
  durationMin?: number;
  capacity?: number;
  joinMode?: 'instant' | 'approval';
  status?: 'active' | 'cancelled';
}

/** Inserts a Spark directly (bypassing validation) and auto-joins the host. */
export async function insertSpark(db: Db, s: RawSpark): Promise<string> {
  const lat = s.lat ?? 12.9716;
  const lng = s.lng ?? 77.5946;
  const startsAt = s.startsAt ?? new Date(Date.now() + 3_600_000);
  const durationMin = s.durationMin ?? 60;
  const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
  const { rows } = await db.query(
    `INSERT INTO sparks (host_id, title, category, exact_point, fuzzed_point, area_label, venue_text,
       starts_at, duration_min, ends_at, capacity, join_mode, status)
     VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($5,$4),4326)::geography, ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,
       'Indiranagar', 'Third Wave Coffee, 12th Main', $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      s.hostId,
      s.title ?? 'Study Jam',
      s.category ?? 'study',
      lat,
      lng,
      startsAt,
      durationMin,
      endsAt,
      s.capacity ?? 6,
      s.joinMode ?? 'instant',
      s.status ?? 'active',
    ],
  );
  await db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [rows[0].id, s.hostId]);
  return rows[0].id;
}

/** Gives a test user an active Host Pro plan, straight in the database. */
/** Gives an account a complete profile: an adult, terms accepted, and a photo. */
export async function completeProfile(db: Db, userId: string): Promise<void> {
  await db.query("UPDATE users SET date_of_birth = '1995-01-01', terms_accepted_at = now(), avatar = 'data:image/png;base64,AAAA' WHERE id = $1", [userId]);
}

export async function makePro(db: Db, userId: string): Promise<void> {
  await db.query(`UPDATE users SET plan = 'pro', plan_until = now() + interval '30 days' WHERE id = $1`, [userId]);
}
