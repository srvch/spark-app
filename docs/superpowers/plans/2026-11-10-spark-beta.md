# Spark Beta (PWA) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a Bengaluru-only PWA where phone-verified users create scheduled Sparks and browse and join Sparks near them.

**Architecture:** One Fastify (TypeScript) API in `server/` backed by Postgres+PostGIS (data, geo queries) and Redis (OTP + rate limits). One React + Vite PWA in `web/` that talks to the API under `/api`. Exact location is withheld server-side from non-members; every state change writes an inbox notification and best-effort web push.

**Tech Stack:** Node 20, TypeScript, Fastify 4, pg, ioredis, zod, jsonwebtoken, web-push, vitest; React 18, Vite, vite-plugin-pwa, react-router, Leaflet/react-leaflet, Playwright; Docker Compose for Postgres+PostGIS and Redis.

**Spec:** `docs/superpowers/specs/2026-11-10-spark-beta-design.md`

## Global Constraints

- Phone numbers: Indian mobiles only, E.164 `^\+91[6-9]\d{9}$`.
- OTP: 6 digits, valid 300 s, 3 verify attempts, rate limit 5 requests/hour per phone and 20/hour per IP.
- Session: JWT in HttpOnly, Secure (in production), SameSite=Lax cookie named `spark_session`, 30 days.
- Categories exactly: `study`, `fitness`, `cowork`, `hobby`, `gaming`, `volunteer`.
- `duration_min` 30–90; `capacity` 2–20 (default 6); `join_mode` in `instant | approval`.
- `starts_at` must be in the future and within 7 days. A host may have at most 5 active, not-yet-ended Sparks.
- Joining is open until `starts_at + 15 minutes`. A user the host removed, or whose request was declined, cannot rejoin that Spark.
- Fuzzed map location is the exact point shifted by a random offset of up to 500 m, generated once per location.
- `exact_point` and `venue_text` are returned only to the host and users with `joins.status = 'joined'`; for everyone else the fields are absent from the JSON.
- Spark coordinates must lie inside the Bengaluru box: lat 12.70–13.25, lng 77.35–77.85.
- All API routes are served under `/api`.
- Admins are the phone numbers in the `ADMIN_PHONES` environment variable (comma separated).
- Nightly job nulls `exact_point` and `venue_text` for Sparks that ended more than 30 days ago.
- Out of scope: badges, reactions, video, payments, Cassandra/Kafka, embeddings, multi-city.

## File Structure

```
spark/
  docker-compose.yml
  docker/init.sql
  server/
    package.json  tsconfig.json  vitest.config.ts
    migrations/001_init.sql
    src/
      config.ts  db.ts  redis.ts  errors.ts  deps.ts  migrate.ts
      app.ts  server.ts
      lib/fuzz.ts  lib/sms.ts  lib/push.ts  lib/auth.ts
      modules/auth/otp.ts  modules/auth/routes.ts
      modules/notifications/service.ts  modules/notifications/routes.ts
      modules/sparks/schema.ts  modules/sparks/service.ts  modules/sparks/routes.ts
      modules/joins/service.ts  modules/joins/routes.ts
      modules/safety/routes.ts
      jobs/retention.ts
    test/
      globalSetup.ts  helpers.ts
      fuzz.test.ts  otp.test.ts  auth.test.ts  sparks.test.ts
      visibility.test.ts  joins.test.ts  notifications.test.ts
      safety.test.ts  retention.test.ts
  web/
    package.json  tsconfig.json  vite.config.ts  index.html
    public/icon-192.png  public/icon-512.png
    src/
      main.tsx  App.tsx  api.ts  auth.tsx  sw.ts  push.ts  format.ts  styles.css
      pages/Login.tsx  pages/Browse.tsx  pages/CreateSpark.tsx
      pages/SparkDetail.tsx  pages/Inbox.tsx
      components/SparkMap.tsx  components/SparkCard.tsx
      format.test.ts  pages/Login.test.tsx
    e2e/happy-path.spec.ts  playwright.config.ts
```

---

## Phase A — Backend

### Task 1: Repo, containers, server scaffold, migrations

**Files:**
- Create: `docker-compose.yml`, `docker/init.sql`, `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`
- Create: `server/migrations/001_init.sql`, `server/src/config.ts`, `server/src/db.ts`, `server/src/redis.ts`, `server/src/errors.ts`, `server/src/migrate.ts`
- Create: `server/test/globalSetup.ts`, `server/test/schema.test.ts`

**Interfaces:**
- Produces: `config` (object), `createPool(url): Db`, `tx<T>(db, fn): Promise<T>`, `type Db = pg.Pool`, `class AppError(status: number, code: string, message: string)`, `migrate(db: Db, dir?: string): Promise<void>`.

- [ ] **Step 1: Initialize git and the compose file**

Run: `cd /Users/saurav/Projects/spark && git init`

`docker-compose.yml`:
```yaml
services:
  postgres:
    image: postgis/postgis:16-3.4
    environment:
      POSTGRES_USER: spark
      POSTGRES_PASSWORD: spark
      POSTGRES_DB: spark
    ports: ["5433:5432"]
    volumes:
      - ./docker/init.sql:/docker-entrypoint-initdb.d/init.sql
      - pgdata:/var/lib/postgresql/data
  redis:
    image: redis:7
    ports: ["6380:6379"]
volumes:
  pgdata:
```

`docker/init.sql`:
```sql
CREATE DATABASE spark_test;
```

Run: `docker compose up -d` — Expected: both containers running.

- [ ] **Step 2: Create server package files**

`server/package.json`:
```json
{
  "name": "spark-server",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "start": "tsx src/server.ts",
    "migrate": "tsx src/migrate.ts",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@fastify/cookie": "^9.3.1",
    "fastify": "^4.28.1",
    "ioredis": "^5.4.1",
    "jsonwebtoken": "^9.0.2",
    "pg": "^8.12.0",
    "web-push": "^3.6.7",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/jsonwebtoken": "^9.0.6",
    "@types/node": "^20.14.0",
    "@types/pg": "^8.11.6",
    "@types/web-push": "^3.6.3",
    "tsx": "^4.16.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0"
  }
}
```

`server/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

`server/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/globalSetup.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL: 'postgres://spark:spark@localhost:5433/spark_test',
      REDIS_URL: 'redis://localhost:6380/1',
      JWT_SECRET: 'test-secret',
      SMS_DRIVER: 'console',
      ADMIN_PHONES: '+919000000001',
    },
  },
});
```

Run: `cd server && npm install` — Expected: installs without errors.

- [ ] **Step 3: Write config, db, redis, errors**

`server/src/config.ts`:
```ts
export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://spark:spark@localhost:5433/spark',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380/0',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  isProd: process.env.NODE_ENV === 'production',
  adminPhones: (process.env.ADMIN_PHONES ?? '').split(',').filter(Boolean),
  smsDriver: process.env.SMS_DRIVER ?? 'console',
  msg91AuthKey: process.env.MSG91_AUTH_KEY ?? '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID ?? '',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
};
```

`server/src/db.ts`:
```ts
import pg from 'pg';

export type Db = pg.Pool;

export function createPool(url: string): Db {
  return new pg.Pool({ connectionString: url });
}

export async function tx<T>(db: Db, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const result = await fn(c);
    await c.query('COMMIT');
    return result;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}
```

`server/src/redis.ts`:
```ts
import { Redis } from 'ioredis';

export function createRedis(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: 2 });
}
```

`server/src/errors.ts`:
```ts
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
```

- [ ] **Step 4: Write the migration**

`server/migrations/001_init.sql`:
```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sparks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (category IN ('study','fitness','cowork','hobby','gaming','volunteer')),
  exact_point geography(Point, 4326),
  fuzzed_point geography(Point, 4326) NOT NULL,
  area_label text NOT NULL,
  venue_text text,
  starts_at timestamptz NOT NULL,
  duration_min int NOT NULL CHECK (duration_min BETWEEN 30 AND 90),
  ends_at timestamptz NOT NULL,
  capacity int NOT NULL CHECK (capacity BETWEEN 2 AND 20),
  join_mode text NOT NULL CHECK (join_mode IN ('instant','approval')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sparks_fuzzed_point_idx ON sparks USING gist (fuzzed_point);
CREATE INDEX sparks_host_idx ON sparks (host_id);

CREATE TABLE joins (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('requested','joined','declined','removed','left')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL,
  spark_id uuid REFERENCES sparks(id) ON DELETE CASCADE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id),
  target_type text NOT NULL CHECK (target_type IN ('spark','user')),
  target_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES users(id),
  blocked_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
```

- [ ] **Step 5: Write the failing schema test and migration runner**

`server/test/schema.test.ts`:
```ts
import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db';
import { config } from '../src/config';

const db = createPool(config.databaseUrl);
afterAll(() => db.end());

describe('schema', () => {
  it('has PostGIS and all tables', async () => {
    const { rows } = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name`,
    );
    const names = rows.map((r) => r.table_name);
    for (const t of ['users', 'sparks', 'joins', 'notifications', 'push_subscriptions', 'reports', 'blocks']) {
      expect(names).toContain(t);
    }
    const ver = await db.query('SELECT postgis_version() AS v');
    expect(ver.rows[0].v).toBeTruthy();
  });
});
```

`server/test/globalSetup.ts`:
```ts
import { createPool } from '../src/db';
import { migrate } from '../src/migrate';

export default async function setup() {
  const db = createPool(process.env.DATABASE_URL!);
  await migrate(db);
  await db.end();
}
```

Run: `cd server && npx vitest run test/schema.test.ts` — Expected: FAIL, `Cannot find module '../src/migrate'`.

- [ ] **Step 6: Implement the migration runner**

`server/src/migrate.ts`:
```ts
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool, type Db } from './db';
import { config } from './config';

const defaultDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function migrate(db: Db, dir = defaultDir): Promise<void> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
  );
  const applied = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(dir, file), 'utf8');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = createPool(config.databaseUrl);
  migrate(db).then(() => db.end());
}
```

- [ ] **Step 7: Run test, then migrate the dev DB**

Run: `cd server && npx vitest run test/schema.test.ts` — Expected: PASS.
Run: `cd server && npm run migrate` — Expected: exits 0.

- [ ] **Step 8: Commit**

```bash
cd /Users/saurav/Projects/spark
printf "node_modules\ndist\n.env\n" > .gitignore
git add -A
git commit -m "chore: scaffold server, containers, and initial schema"
```

---

### Task 2: Location fuzzing utility

**Files:**
- Create: `server/src/lib/fuzz.ts`
- Test: `server/test/fuzz.test.ts`

**Interfaces:**
- Produces: `interface LatLng { lat: number; lng: number }`, `fuzzPoint(lat: number, lng: number, maxMeters?: number, rand?: () => number): LatLng`, `distanceMeters(a: LatLng, b: LatLng): number`.

- [ ] **Step 1: Write the failing test**

`server/test/fuzz.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { distanceMeters, fuzzPoint } from '../src/lib/fuzz';

describe('fuzzPoint', () => {
  const origin = { lat: 12.9716, lng: 77.5946 };

  it('stays within 500 m over many draws', () => {
    for (let i = 0; i < 2000; i++) {
      const p = fuzzPoint(origin.lat, origin.lng);
      expect(distanceMeters(origin, p)).toBeLessThanOrEqual(500.5);
    }
  });

  it('actually moves the point', () => {
    const moved = Array.from({ length: 50 }, () => fuzzPoint(origin.lat, origin.lng)).filter(
      (p) => distanceMeters(origin, p) > 10,
    );
    expect(moved.length).toBeGreaterThan(40);
  });

  it('is deterministic for a fixed random source', () => {
    const seq = [0.25, 0.5];
    let i = 0;
    const rand = () => seq[i++ % seq.length];
    const a = fuzzPoint(origin.lat, origin.lng, 500, rand);
    i = 0;
    const b = fuzzPoint(origin.lat, origin.lng, 500, rand);
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd server && npx vitest run test/fuzz.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`server/src/lib/fuzz.ts`:
```ts
export interface LatLng {
  lat: number;
  lng: number;
}

const METERS_PER_DEG_LAT = 111_320;

export function fuzzPoint(lat: number, lng: number, maxMeters = 500, rand: () => number = Math.random): LatLng {
  const r = maxMeters * Math.sqrt(rand());
  const theta = 2 * Math.PI * rand();
  const dLat = (r * Math.cos(theta)) / METERS_PER_DEG_LAT;
  const dLng = (r * Math.sin(theta)) / (METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

export function distanceMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd server && npx vitest run test/fuzz.test.ts` — Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add server/src/lib/fuzz.ts server/test/fuzz.test.ts
git commit -m "feat: add location fuzzing utility"
```

---

### Task 3: App shell, deps, SMS and push adapters, test helpers

**Files:**
- Create: `server/src/deps.ts`, `server/src/lib/sms.ts`, `server/src/lib/push.ts`, `server/src/lib/auth.ts`, `server/src/app.ts`, `server/src/server.ts`
- Create: `server/test/helpers.ts`
- Test: `server/test/app.test.ts`

**Interfaces:**
- Produces:
  - `interface Deps { db: Db; redis: Redis; sms: SmsSender; push: PushSender }`
  - `interface SmsSender { send(phone: string, code: string): Promise<void> }`; `class ConsoleSms implements SmsSender { lastCode(phone: string): string | undefined }`; `class Msg91Sms implements SmsSender`
  - `interface PushSubscriptionRecord { endpoint: string; p256dh: string; auth: string }`; `interface PushSender { send(sub: PushSubscriptionRecord, payload: object): Promise<void> }`; `class WebPushSender`; `class FakePush implements PushSender { sent: {endpoint:string;payload:object}[]; failWith?: number }`
  - `signSession(userId: string): string`; `requireAuth: preHandler` setting `req.userId: string`; `requireAdmin` preHandler.
  - `buildApp(deps: Deps): Promise<FastifyInstance>` — registers all routes under `/api` (later tasks add their `registerXRoutes(app, deps)` calls).
  - Test helpers: `buildTestApp(): Promise<TestCtx>` with `{ app, deps, sms, push, login(phone, name?): Promise<{cookie: string; userId: string}>, reset(): Promise<void>, close(): Promise<void> }`; `insertSpark(db, overrides): Promise<string>`.

- [ ] **Step 1: Write the failing test**

`server/test/app.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('app shell', () => {
  it('serves health', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('returns 401 JSON for protected routes without a session', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('unauthenticated');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd server && npx vitest run test/app.test.ts` — Expected: FAIL, `./helpers` not found.

- [ ] **Step 3: Write adapters**

`server/src/lib/sms.ts`:
```ts
import { config } from '../config';

export interface SmsSender {
  send(phone: string, code: string): Promise<void>;
}

export class ConsoleSms implements SmsSender {
  private codes = new Map<string, string>();

  async send(phone: string, code: string): Promise<void> {
    this.codes.set(phone, code);
    if (!config.isProd) console.log(`[sms] OTP for ${phone}: ${code}`);
  }

  lastCode(phone: string): string | undefined {
    return this.codes.get(phone);
  }
}

export class Msg91Sms implements SmsSender {
  async send(phone: string, code: string): Promise<void> {
    const mobile = phone.replace('+', '');
    const url = new URL('https://control.msg91.com/api/v5/otp');
    url.searchParams.set('template_id', config.msg91TemplateId);
    url.searchParams.set('mobile', mobile);
    url.searchParams.set('otp', code);
    const res = await fetch(url, { method: 'POST', headers: { authkey: config.msg91AuthKey } });
    if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
  }
}
```

`server/src/lib/push.ts`:
```ts
import webpush from 'web-push';
import { config } from '../config';

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  send(sub: PushSubscriptionRecord, payload: object): Promise<void>;
}

export class WebPushSender implements PushSender {
  constructor() {
    if (config.vapidPublicKey && config.vapidPrivateKey) {
      webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
    }
  }

  async send(sub: PushSubscriptionRecord, payload: object): Promise<void> {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
    );
  }
}

export class FakePush implements PushSender {
  sent: { endpoint: string; payload: object }[] = [];
  failWith?: number;

  async send(sub: PushSubscriptionRecord, payload: object): Promise<void> {
    if (this.failWith) {
      const err = new Error('push failed') as Error & { statusCode: number };
      err.statusCode = this.failWith;
      throw err;
    }
    this.sent.push({ endpoint: sub.endpoint, payload });
  }
}
```

`server/src/deps.ts`:
```ts
import type { Redis } from 'ioredis';
import type { Db } from './db';
import type { SmsSender } from './lib/sms';
import type { PushSender } from './lib/push';

export interface Deps {
  db: Db;
  redis: Redis;
  sms: SmsSender;
  push: PushSender;
}
```

`server/src/lib/auth.ts`:
```ts
import jwt from 'jsonwebtoken';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config';
import { AppError } from '../errors';
import type { Db } from '../db';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

export const SESSION_COOKIE = 'spark_session';

export function signSession(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '30d' });
}

export async function requireAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) throw new AppError(401, 'unauthenticated', 'Sign in required');
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    req.userId = payload.sub;
  } catch {
    throw new AppError(401, 'unauthenticated', 'Sign in required');
  }
}

export function requireAdmin(db: Db) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireAuth(req, reply);
    const { rows } = await db.query('SELECT phone FROM users WHERE id = $1', [req.userId]);
    if (!rows[0] || !config.adminPhones.includes(rows[0].phone)) {
      throw new AppError(403, 'forbidden', 'Admins only');
    }
  };
}
```

- [ ] **Step 4: Write the app builder and server entry**

`server/src/app.ts`:
```ts
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import { AppError } from './errors';
import type { Deps } from './deps';

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ code: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({ code: 'invalid_input', message: err.issues.map((i) => i.message).join('; ') });
    }
    console.error(err);
    return reply.status(500).send({ code: 'internal', message: 'Something went wrong' });
  });

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      // Route modules are registered here by later tasks.
    },
    { prefix: '/api' },
  );

  void deps;
  return app;
}
```

`server/src/server.ts`:
```ts
import { buildApp } from './app';
import { config } from './config';
import { createPool } from './db';
import { createRedis } from './redis';
import { ConsoleSms, Msg91Sms } from './lib/sms';
import { WebPushSender } from './lib/push';

const deps = {
  db: createPool(config.databaseUrl),
  redis: createRedis(config.redisUrl),
  sms: config.smsDriver === 'msg91' ? new Msg91Sms() : new ConsoleSms(),
  push: new WebPushSender(),
};

const app = await buildApp(deps);
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`Spark API listening on :${config.port}`);
```

- [ ] **Step 5: Write test helpers**

`server/test/helpers.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { config } from '../src/config';
import { createPool } from '../src/db';
import { createRedis } from '../src/redis';
import { ConsoleSms } from '../src/lib/sms';
import { FakePush } from '../src/lib/push';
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
  const deps: Deps = { db: createPool(config.databaseUrl), redis: createRedis(config.redisUrl), sms, push };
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
      const setCookie = res.headers['set-cookie'];
      const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
      const cookie = raw.split(';')[0];
      return { cookie, userId: res.json().userId };
    },
    async reset() {
      await deps.db.query(
        'TRUNCATE reports, blocks, push_subscriptions, notifications, joins, sparks, users RESTART IDENTITY CASCADE',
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
```

- [ ] **Step 6: Add `/api/me` placeholder so the 401 test can pass**

In `server/src/app.ts`, replace the comment line `// Route modules are registered here by later tasks.` with:
```ts
      api.get('/me', { preHandler: requireAuth }, async (req) => ({ userId: req.userId }));
```
and add `import { requireAuth } from './lib/auth';` at the top. (Task 4 replaces this with the real `/me`.)

- [ ] **Step 7: Run test to verify it passes**

Run: `cd server && npx vitest run test/app.test.ts` — Expected: PASS (2 tests).

- [ ] **Step 8: Commit**

```bash
git add server
git commit -m "feat: app shell, adapters, and test helpers"
```

---

### Task 4: Phone OTP sign-in

**Files:**
- Create: `server/src/modules/auth/otp.ts`, `server/src/modules/auth/routes.ts`
- Modify: `server/src/app.ts` (register auth routes, remove placeholder `/me`)
- Test: `server/test/otp.test.ts`, `server/test/auth.test.ts`

**Interfaces:**
- Consumes: `Deps`, `AppError`, `signSession`, `requireAuth`, `SESSION_COOKIE`.
- Produces: `requestOtp(deps: Deps, phone: string, ip: string): Promise<void>`; `verifyOtp(deps: Deps, phone: string, code: string): Promise<void>` (throws `AppError`); `registerAuthRoutes(app: FastifyInstance, deps: Deps): void` exposing `POST /api/auth/otp/request`, `POST /api/auth/otp/verify`, `GET /api/me`, `PATCH /api/me`, `POST /api/auth/logout`, and the dev-only `GET /api/dev/otp/:phone` (only when `SMS_DRIVER=console` and not production).

- [ ] **Step 1: Write the failing OTP unit tests**

`server/test/otp.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { requestOtp, verifyOtp } from '../src/modules/auth/otp';

let t: TestCtx;
const phone = '+919876543210';
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('otp', () => {
  it('sends a 6-digit code and verifies it once', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const code = t.sms.lastCode(phone)!;
    expect(code).toMatch(/^\d{6}$/);
    await expect(verifyOtp(t.deps, phone, code)).resolves.toBeUndefined();
    await expect(verifyOtp(t.deps, phone, code)).rejects.toMatchObject({ code: 'otp_invalid' });
  });

  it('rejects a wrong code and locks after 3 attempts', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const code = t.sms.lastCode(phone)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 3; i++) {
      await expect(verifyOtp(t.deps, phone, wrong)).rejects.toMatchObject({ code: 'otp_invalid' });
    }
    await expect(verifyOtp(t.deps, phone, code)).rejects.toMatchObject({ code: 'otp_invalid' });
  });

  it('rate limits requests per phone (5/hour)', async () => {
    for (let i = 0; i < 5; i++) await requestOtp(t.deps, phone, `2.2.2.${i}`);
    await expect(requestOtp(t.deps, phone, '2.2.2.99')).rejects.toMatchObject({ status: 429 });
  });

  it('rate limits requests per IP (20/hour)', async () => {
    for (let i = 0; i < 20; i++) await requestOtp(t.deps, `+9198765${String(10000 + i)}`, '3.3.3.3');
    await expect(requestOtp(t.deps, '+919876599999', '3.3.3.3')).rejects.toMatchObject({ status: 429 });
  });

  it('rejects non-Indian or malformed numbers', async () => {
    await expect(requestOtp(t.deps, '+14155550123', '1.1.1.1')).rejects.toMatchObject({ code: 'invalid_phone' });
    await expect(requestOtp(t.deps, '9876543210', '1.1.1.1')).rejects.toMatchObject({ code: 'invalid_phone' });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd server && npx vitest run test/otp.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement OTP logic**

`server/src/modules/auth/otp.ts`:
```ts
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';

const PHONE_RE = /^\+91[6-9]\d{9}$/;
const OTP_TTL_S = 300;
const MAX_ATTEMPTS = 3;
const PHONE_LIMIT = 5;
const IP_LIMIT = 20;
const WINDOW_S = 3600;

const hash = (code: string) => createHash('sha256').update(code).digest();

export function assertValidPhone(phone: string): void {
  if (!PHONE_RE.test(phone)) throw new AppError(400, 'invalid_phone', 'Enter a valid Indian mobile number');
}

async function hit(deps: Deps, key: string, limit: number): Promise<void> {
  const n = await deps.redis.incr(key);
  if (n === 1) await deps.redis.expire(key, WINDOW_S);
  if (n > limit) throw new AppError(429, 'rate_limited', 'Too many requests. Try again later.');
}

export async function requestOtp(deps: Deps, phone: string, ip: string): Promise<void> {
  assertValidPhone(phone);
  await hit(deps, `otp:rl:phone:${phone}`, PHONE_LIMIT);
  await hit(deps, `otp:rl:ip:${ip}`, IP_LIMIT);

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await deps.redis.set(`otp:code:${phone}`, hash(code).toString('hex'), 'EX', OTP_TTL_S);
  await deps.redis.del(`otp:attempts:${phone}`);
  try {
    await deps.sms.send(phone, code);
  } catch {
    throw new AppError(502, 'sms_failed', 'Could not send the code. Please retry shortly.');
  }
}

export async function verifyOtp(deps: Deps, phone: string, code: string): Promise<void> {
  assertValidPhone(phone);
  const invalid = new AppError(400, 'otp_invalid', 'That code is not valid');
  const stored = await deps.redis.get(`otp:code:${phone}`);
  if (!stored) throw invalid;

  const attempts = await deps.redis.incr(`otp:attempts:${phone}`);
  if (attempts === 1) await deps.redis.expire(`otp:attempts:${phone}`, OTP_TTL_S);
  if (attempts > MAX_ATTEMPTS) {
    await deps.redis.del(`otp:code:${phone}`);
    throw invalid;
  }

  const ok =
    /^\d{6}$/.test(code) && timingSafeEqual(Buffer.from(stored, 'hex'), hash(code));
  if (!ok) throw invalid;

  await deps.redis.del(`otp:code:${phone}`, `otp:attempts:${phone}`);
}
```

- [ ] **Step 4: Run OTP tests**

Run: `cd server && npx vitest run test/otp.test.ts` — Expected: PASS (5 tests).

- [ ] **Step 5: Write the failing auth route tests**

`server/test/auth.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
const phone = '+919876543210';
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('auth routes', () => {
  it('signs in via OTP, sets a session cookie, and returns /me', async () => {
    const { cookie, userId } = await t.login(phone, 'Asha');
    expect(cookie).toContain('spark_session=');
    const me = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ userId, phone, displayName: 'Asha' });
  });

  it('requires a display name for a new user', async () => {
    await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone } });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { phone, code: t.sms.lastCode(phone) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('name_required');
  });

  it('keeps the same user on a second login', async () => {
    const a = await t.login(phone, 'Asha');
    const b = await t.login(phone);
    expect(b.userId).toBe(a.userId);
  });

  it('updates the display name', async () => {
    const { cookie } = await t.login(phone, 'Asha');
    const res = await t.app.inject({
      method: 'PATCH',
      url: '/api/me',
      headers: { cookie },
      payload: { displayName: 'Asha K' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().displayName).toBe('Asha K');
  });

  it('exposes the latest OTP on the dev endpoint when using the console driver', async () => {
    await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone } });
    const res = await t.app.inject({ method: 'GET', url: `/api/dev/otp/${encodeURIComponent(phone)}` });
    expect(res.json().code).toBe(t.sms.lastCode(phone));
  });

  it('logout clears the cookie', async () => {
    const { cookie } = await t.login(phone, 'Asha');
    const res = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['set-cookie'])).toContain('spark_session=;');
  });
});
```

- [ ] **Step 6: Run to verify failure**

Run: `cd server && npx vitest run test/auth.test.ts` — Expected: FAIL (404 on `/api/auth/otp/request`).

- [ ] **Step 7: Implement the routes and wire them in**

`server/src/modules/auth/routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { config } from '../../config';
import { ConsoleSms } from '../../lib/sms';
import { SESSION_COOKIE, requireAuth, signSession } from '../../lib/auth';
import type { Deps } from '../../deps';
import { requestOtp, verifyOtp } from './otp';

const requestSchema = z.object({ phone: z.string() });
const verifySchema = z.object({
  phone: z.string(),
  code: z.string(),
  displayName: z.string().trim().min(1).max(40).optional(),
});
const patchSchema = z.object({ displayName: z.string().trim().min(1).max(40) });

export function registerAuthRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/auth/otp/request', async (req) => {
    const { phone } = requestSchema.parse(req.body);
    await requestOtp(deps, phone, req.ip);
    return { ok: true };
  });

  app.post('/auth/otp/verify', async (req, reply) => {
    const { phone, code, displayName } = verifySchema.parse(req.body);
    await verifyOtp(deps, phone, code);

    const existing = await deps.db.query('SELECT id, display_name FROM users WHERE phone = $1', [phone]);
    let userId: string;
    if (existing.rows[0]) {
      userId = existing.rows[0].id;
      if (displayName && !existing.rows[0].display_name) {
        await deps.db.query('UPDATE users SET display_name = $1 WHERE id = $2', [displayName, userId]);
      }
    } else {
      if (!displayName) throw new AppError(400, 'name_required', 'Choose a display name to continue');
      const created = await deps.db.query(
        'INSERT INTO users (phone, display_name) VALUES ($1, $2) RETURNING id',
        [phone, displayName],
      );
      userId = created.rows[0].id;
    }

    reply.setCookie(SESSION_COOKIE, signSession(userId), {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
      path: '/',
      maxAge: 30 * 24 * 3600,
    });
    return { userId };
  });

  app.post('/auth/logout', { preHandler: requireAuth }, async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/me', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query('SELECT id, phone, display_name FROM users WHERE id = $1', [req.userId]);
    if (!rows[0]) throw new AppError(401, 'unauthenticated', 'Sign in required');
    return {
      userId: rows[0].id,
      phone: rows[0].phone,
      displayName: rows[0].display_name,
      isAdmin: config.adminPhones.includes(rows[0].phone),
    };
  });

  app.patch('/me', { preHandler: requireAuth }, async (req) => {
    const { displayName } = patchSchema.parse(req.body);
    await deps.db.query('UPDATE users SET display_name = $1 WHERE id = $2', [displayName, req.userId]);
    return { displayName };
  });

  if (config.smsDriver === 'console' && !config.isProd && deps.sms instanceof ConsoleSms) {
    const sms = deps.sms;
    app.get('/dev/otp/:phone', async (req) => ({ code: sms.lastCode((req.params as { phone: string }).phone) }));
  }
}
```

In `server/src/app.ts`: remove the placeholder `/me` route and the `requireAuth` import, add `import { registerAuthRoutes } from './modules/auth/routes';`, and inside the `/api` plugin replace the placeholder with:
```ts
      registerAuthRoutes(api, deps);
```
Change the test in `server/test/app.test.ts` expecting 401 on `/api/me` — it still passes (real `/me` also requires auth).

- [ ] **Step 8: Run tests**

Run: `cd server && npx vitest run test/auth.test.ts test/app.test.ts test/otp.test.ts` — Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add server
git commit -m "feat: phone OTP sign-in with rate limits and sessions"
```

---

### Task 5: Notifications service and routes (inbox + web push)

**Files:**
- Create: `server/src/modules/notifications/service.ts`, `server/src/modules/notifications/routes.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/notifications.test.ts`

**Interfaces:**
- Consumes: `Deps`, `tx`, `PushSender`, `requireAuth`.
- Produces:
  - `type NotificationType = 'join_requested' | 'member_joined' | 'request_accepted' | 'request_declined' | 'spark_edited' | 'spark_cancelled' | 'removed_from_spark'`
  - `interface NotificationInput { userId: string; type: NotificationType; sparkId: string }`
  - `withNotifications<T>(deps: Deps, fn: (c: PoolClient, notify: (n: NotificationInput) => void) => Promise<T>): Promise<T>` — runs `fn` in a transaction, inserts the queued notification rows before commit, then sends pushes best-effort after commit (never throws).
  - `registerNotificationRoutes(app, deps)`: `GET /api/notifications`, `POST /api/notifications/read`, `POST /api/push/subscribe`, `GET /api/push/public-key`.

- [ ] **Step 1: Write the failing tests**

`server/test/notifications.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { withNotifications } from '../src/modules/notifications/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

async function setup() {
  const a = await t.login('+919876543210', 'Asha');
  const sparkId = await insertSpark(t.deps.db, { hostId: a.userId });
  return { a, sparkId };
}

async function subscribe(cookie: string, endpoint = 'https://push.example/abc') {
  return t.app.inject({
    method: 'POST',
    url: '/api/push/subscribe',
    headers: { cookie },
    payload: { endpoint, keys: { p256dh: 'p', auth: 'a' } },
  });
}

describe('notifications', () => {
  it('writes an inbox row and sends a push when subscribed', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie);
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0]).toMatchObject({ type: 'member_joined', sparkId, read: false });
    expect(t.push.sent).toHaveLength(1);
  });

  it('still writes the inbox row when push fails, and removes dead subscriptions on 410', async () => {
    const { a, sparkId } = await setup();
    await subscribe(a.cookie);
    t.push.failWith = 410;
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'spark_cancelled', sparkId });
    });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items).toHaveLength(1);
    const subs = await t.deps.db.query('SELECT 1 FROM push_subscriptions');
    expect(subs.rowCount).toBe(0);
  });

  it('does not write notifications if the surrounding transaction rolls back', async () => {
    const { a, sparkId } = await setup();
    await expect(
      withNotifications(t.deps, async (_c, notify) => {
        notify({ userId: a.userId, type: 'member_joined', sparkId });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const n = await t.deps.db.query('SELECT 1 FROM notifications');
    expect(n.rowCount).toBe(0);
    expect(t.push.sent).toHaveLength(0);
  });

  it('marks notifications read', async () => {
    const { a, sparkId } = await setup();
    await withNotifications(t.deps, async (_c, notify) => {
      notify({ userId: a.userId, type: 'member_joined', sparkId });
    });
    await t.app.inject({ method: 'POST', url: '/api/notifications/read', headers: { cookie: a.cookie } });
    const list = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: a.cookie } });
    expect(list.json().items[0].read).toBe(true);
    expect(list.json().unread).toBe(0);
  });

  it('upserts a subscription for the same endpoint', async () => {
    const { a } = await setup();
    await subscribe(a.cookie);
    await subscribe(a.cookie);
    const subs = await t.deps.db.query('SELECT 1 FROM push_subscriptions');
    expect(subs.rowCount).toBe(1);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/notifications.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement the service**

`server/src/modules/notifications/service.ts`:
```ts
import type { PoolClient } from 'pg';
import { tx } from '../../db';
import type { Deps } from '../../deps';

export type NotificationType =
  | 'join_requested'
  | 'member_joined'
  | 'request_accepted'
  | 'request_declined'
  | 'spark_edited'
  | 'spark_cancelled'
  | 'removed_from_spark';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  sparkId: string;
}

const TITLES: Record<NotificationType, string> = {
  join_requested: 'Someone wants to join your Spark',
  member_joined: 'Someone joined your Spark',
  request_accepted: 'You are in! Your request was accepted',
  request_declined: 'Your request was declined',
  spark_edited: 'A Spark you joined was updated',
  spark_cancelled: 'A Spark you joined was cancelled',
  removed_from_spark: 'You were removed from a Spark',
};

export const titleFor = (type: NotificationType): string => TITLES[type];

export async function withNotifications<T>(
  deps: Deps,
  fn: (c: PoolClient, notify: (n: NotificationInput) => void) => Promise<T>,
): Promise<T> {
  const pending: NotificationInput[] = [];
  const result = await tx(deps.db, async (c) => {
    const out = await fn(c, (n) => pending.push(n));
    for (const n of pending) {
      await c.query('INSERT INTO notifications (user_id, type, spark_id) VALUES ($1, $2, $3)', [
        n.userId,
        n.type,
        n.sparkId,
      ]);
    }
    return out;
  });
  await sendPushes(deps, pending);
  return result;
}

async function sendPushes(deps: Deps, items: NotificationInput[]): Promise<void> {
  for (const n of items) {
    try {
      const { rows } = await deps.db.query(
        'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1',
        [n.userId],
      );
      for (const sub of rows) {
        try {
          await deps.push.send(sub, { type: n.type, sparkId: n.sparkId, title: titleFor(n.type) });
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await deps.db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
          } else {
            console.warn('push failed', status ?? err);
          }
        }
      }
    } catch (err) {
      console.warn('push dispatch failed', err);
    }
  }
}
```

- [ ] **Step 4: Implement the routes and register them**

`server/src/modules/notifications/routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../../config';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { titleFor, type NotificationType } from './service';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
});

export function registerNotificationRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/notifications', { preHandler: requireAuth }, async (req) => {
    const { rows } = await deps.db.query(
      `SELECT id, type, spark_id, read_at, created_at FROM notifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [req.userId],
    );
    const items = rows.map((r) => ({
      id: r.id,
      type: r.type as NotificationType,
      title: titleFor(r.type),
      sparkId: r.spark_id,
      read: r.read_at !== null,
      createdAt: r.created_at,
    }));
    return { items, unread: items.filter((i) => !i.read).length };
  });

  app.post('/notifications/read', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [
      req.userId,
    ]);
    return { ok: true };
  });

  app.post('/push/subscribe', { preHandler: requireAuth }, async (req) => {
    const { endpoint, keys } = subscribeSchema.parse(req.body);
    await deps.db.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [req.userId, endpoint, keys.p256dh, keys.auth],
    );
    return { ok: true };
  });

  app.get('/push/public-key', async () => ({ key: config.vapidPublicKey }));
}
```

In `server/src/app.ts` add `import { registerNotificationRoutes } from './modules/notifications/routes';` and, after `registerAuthRoutes(api, deps);`:
```ts
      registerNotificationRoutes(api, deps);
```

- [ ] **Step 5: Run tests**

Run: `cd server && npx vitest run test/notifications.test.ts` — Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add server
git commit -m "feat: notification inbox with best-effort web push"
```

---

### Task 6: Create, edit, cancel Sparks

**Files:**
- Create: `server/src/modules/sparks/schema.ts`, `server/src/modules/sparks/service.ts` (create/update/cancel), `server/src/modules/sparks/routes.ts` (write routes first; read routes in Task 7)
- Modify: `server/src/app.ts`
- Test: `server/test/sparks.test.ts`

**Interfaces:**
- Consumes: `Deps`, `tx`, `AppError`, `fuzzPoint`, `withNotifications`, `requireAuth`, `insertSpark` (tests).
- Produces:
  - `CATEGORIES` const tuple; `interface SparkInput { title: string; description: string; category: Category; lat: number; lng: number; areaLabel: string; venueText: string; startsAt: Date; durationMin: number; capacity: number; joinMode: 'instant' | 'approval' }`
  - `createSparkSchema`, `updateSparkSchema` (zod); `BENGALURU_BOUNDS`.
  - `createSpark(deps: Deps, hostId: string, input: SparkInput, now?: Date): Promise<string>`
  - `updateSpark(deps: Deps, hostId: string, sparkId: string, patch: Partial<SparkInput>, now?: Date): Promise<void>`
  - `cancelSpark(deps: Deps, hostId: string, sparkId: string): Promise<void>`
  - Routes: `POST /api/sparks` (201 `{ id }`), `PATCH /api/sparks/:id`, `POST /api/sparks/:id/cancel`.

- [ ] **Step 1: Write the failing tests**

`server/test/sparks.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { distanceMeters } from '../src/lib/fuzz';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const body = (over: Record<string, unknown> = {}) => ({
  title: 'Morning yoga',
  description: 'Bring a mat',
  category: 'fitness',
  lat: 12.9716,
  lng: 77.5946,
  areaLabel: 'Cubbon Park',
  venueText: 'Near the bandstand',
  startsAt: inHours(2),
  durationMin: 60,
  capacity: 6,
  joinMode: 'instant',
  ...over,
});

async function create(cookie: string, over: Record<string, unknown> = {}) {
  return t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie }, payload: body(over) });
}

describe('create Spark', () => {
  it('creates a Spark, auto-joins the host, and stores a fuzzed point within 500 m', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const res = await create(a.cookie);
    expect(res.statusCode).toBe(201);
    const id = res.json().id;

    const j = await t.deps.db.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [id, a.userId]);
    expect(j.rows[0].status).toBe('joined');

    const { rows } = await t.deps.db.query(
      `SELECT ST_Y(exact_point::geometry) AS elat, ST_X(exact_point::geometry) AS elng,
              ST_Y(fuzzed_point::geometry) AS flat, ST_X(fuzzed_point::geometry) AS flng,
              ends_at - starts_at AS len FROM sparks WHERE id = $1`,
      [id],
    );
    const r = rows[0];
    expect(distanceMeters({ lat: r.elat, lng: r.elng }, { lat: r.flat, lng: r.flng })).toBeLessThanOrEqual(500.5);
    expect(r.len.hours * 60 + r.len.minutes).toBe(60);
  });

  it.each([
    ['past start', { startsAt: new Date(Date.now() - 60_000).toISOString() }, 'start_in_past'],
    ['start beyond 7 days', { startsAt: inHours(24 * 8) }, 'start_too_far'],
  ])('rejects %s', async (_n, over, code) => {
    const a = await t.login('+919876543210', 'Asha');
    const res = await create(a.cookie, over);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe(code);
  });

  it.each([
    ['duration 20', { durationMin: 20 }],
    ['duration 120', { durationMin: 120 }],
    ['capacity 1', { capacity: 1 }],
    ['capacity 21', { capacity: 21 }],
    ['bad category', { category: 'karaoke' }],
    ['outside Bengaluru', { lat: 28.6, lng: 77.2 }],
    ['empty title', { title: '' }],
  ])('rejects invalid input: %s', async (_n, over) => {
    const a = await t.login('+919876543210', 'Asha');
    const res = await create(a.cookie, over);
    expect(res.statusCode).toBe(400);
  });

  it('defaults capacity to 6', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const payload = body();
    delete (payload as Record<string, unknown>).capacity;
    const res = await t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie: a.cookie }, payload });
    const { rows } = await t.deps.db.query('SELECT capacity FROM sparks WHERE id = $1', [res.json().id]);
    expect(rows[0].capacity).toBe(6);
  });

  it('limits a host to 5 active Sparks', async () => {
    const a = await t.login('+919876543210', 'Asha');
    for (let i = 0; i < 5; i++) expect((await create(a.cookie)).statusCode).toBe(201);
    const sixth = await create(a.cookie);
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().code).toBe('host_limit');
  });

  it('requires sign-in', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/sparks', payload: body() });
    expect(res.statusCode).toBe(401);
  });
});

describe('edit and cancel', () => {
  it('lets only the host edit, and notifies joined members', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const b = await t.login('+919876543211', 'Ben');
    const id = (await create(a.cookie)).json().id;
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [id, b.userId]);

    const forbidden = await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: b.cookie }, payload: { title: 'Hacked' },
    });
    expect(forbidden.statusCode).toBe(403);

    const ok = await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: a.cookie },
      payload: { venueText: 'Main lawn', startsAt: inHours(3) },
    });
    expect(ok.statusCode).toBe(200);
    const n = await t.deps.db.query(`SELECT user_id, type FROM notifications`);
    expect(n.rows).toEqual([{ user_id: b.userId, type: 'spark_edited' }]);
  });

  it('does not notify for cosmetic edits (title/description only)', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const b = await t.login('+919876543211', 'Ben');
    const id = (await create(a.cookie)).json().id;
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [id, b.userId]);
    await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: a.cookie }, payload: { description: 'New text' },
    });
    expect((await t.deps.db.query('SELECT 1 FROM notifications')).rowCount).toBe(0);
  });

  it('rejects capacity below the joined count', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const b = await t.login('+919876543211', 'Ben');
    const c = await t.login('+919876543212', 'Chi');
    const id = (await create(a.cookie)).json().id;
    for (const u of [b, c]) {
      await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [id, u.userId]);
    }
    const res = await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: a.cookie }, payload: { capacity: 2 },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('capacity_below_joined');
  });

  it('regenerates the fuzzed point when the location changes', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const id = (await create(a.cookie)).json().id;
    await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: a.cookie },
      payload: { lat: 12.9352, lng: 77.6245, areaLabel: 'Koramangala' },
    });
    const { rows } = await t.deps.db.query(
      `SELECT ST_Y(exact_point::geometry) AS elat, ST_X(exact_point::geometry) AS elng,
              ST_Y(fuzzed_point::geometry) AS flat, ST_X(fuzzed_point::geometry) AS flng FROM sparks WHERE id = $1`,
      [id],
    );
    expect(rows[0].elat).toBeCloseTo(12.9352, 4);
    expect(distanceMeters({ lat: rows[0].elat, lng: rows[0].elng }, { lat: rows[0].flat, lng: rows[0].flng })).toBeLessThanOrEqual(500.5);
  });

  it('cancels, notifies joined and requested users, and blocks further edits', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const b = await t.login('+919876543211', 'Ben');
    const c = await t.login('+919876543212', 'Chi');
    const id = (await create(a.cookie)).json().id;
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined'), ($1, $3, 'requested')`, [id, b.userId, c.userId]);

    const res = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/cancel`, headers: { cookie: a.cookie } });
    expect(res.statusCode).toBe(200);
    const n = await t.deps.db.query(`SELECT user_id FROM notifications WHERE type = 'spark_cancelled' ORDER BY user_id`);
    expect(n.rows.map((r) => r.user_id).sort()).toEqual([b.userId, c.userId].sort());

    const edit = await t.app.inject({
      method: 'PATCH', url: `/api/sparks/${id}`, headers: { cookie: a.cookie }, payload: { title: 'x y z' },
    });
    expect(edit.statusCode).toBe(410);
  });

  it('only the host can cancel', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const b = await t.login('+919876543211', 'Ben');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    const res = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/cancel`, headers: { cookie: b.cookie } });
    expect(res.statusCode).toBe(403);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/sparks.test.ts` — Expected: FAIL (404 for `/api/sparks`).

- [ ] **Step 3: Write the schemas**

`server/src/modules/sparks/schema.ts`:
```ts
import { z } from 'zod';

export const CATEGORIES = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'] as const;
export type Category = (typeof CATEGORIES)[number];

export const BENGALURU_BOUNDS = { minLat: 12.7, maxLat: 13.25, minLng: 77.35, maxLng: 77.85 };

export interface SparkInput {
  title: string;
  description: string;
  category: Category;
  lat: number;
  lng: number;
  areaLabel: string;
  venueText: string;
  startsAt: Date;
  durationMin: number;
  capacity: number;
  joinMode: 'instant' | 'approval';
}

const lat = z.number().min(BENGALURU_BOUNDS.minLat).max(BENGALURU_BOUNDS.maxLat);
const lng = z.number().min(BENGALURU_BOUNDS.minLng).max(BENGALURU_BOUNDS.maxLng);

export const createSparkSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  category: z.enum(CATEGORIES),
  lat,
  lng,
  areaLabel: z.string().trim().min(1).max(80),
  venueText: z.string().trim().min(1).max(200),
  startsAt: z.coerce.date(),
  durationMin: z.number().int().min(30).max(90),
  capacity: z.number().int().min(2).max(20).default(6),
  joinMode: z.enum(['instant', 'approval']),
});

export const updateSparkSchema = createSparkSchema.partial().refine(
  (v) => (v.lat === undefined) === (v.lng === undefined),
  { message: 'lat and lng must be updated together' },
);
```

- [ ] **Step 4: Implement the service**

`server/src/modules/sparks/service.ts`:
```ts
import type { PoolClient } from 'pg';
import { tx } from '../../db';
import { AppError } from '../../errors';
import { fuzzPoint } from '../../lib/fuzz';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';
import type { SparkInput } from './schema';

const MAX_ACTIVE_HOSTED = 5;
const MAX_LEAD_MS = 7 * 24 * 3_600_000;

function assertStartWindow(startsAt: Date, now: Date): void {
  if (startsAt.getTime() <= now.getTime()) throw new AppError(422, 'start_in_past', 'Start time must be in the future');
  if (startsAt.getTime() - now.getTime() > MAX_LEAD_MS) {
    throw new AppError(422, 'start_too_far', 'Start time must be within 7 days');
  }
}

const point = (lat: number, lng: number) => `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;

export async function createSpark(deps: Deps, hostId: string, input: SparkInput, now = new Date()): Promise<string> {
  assertStartWindow(input.startsAt, now);
  const f = fuzzPoint(input.lat, input.lng);
  const endsAt = new Date(input.startsAt.getTime() + input.durationMin * 60_000);

  return tx(deps.db, async (c) => {
    await c.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [hostId]);
    const { rows: counts } = await c.query(
      `SELECT count(*)::int AS n FROM sparks WHERE host_id = $1 AND status = 'active' AND ends_at > $2`,
      [hostId, now],
    );
    if (counts[0].n >= MAX_ACTIVE_HOSTED) {
      throw new AppError(429, 'host_limit', 'You can host up to 5 active Sparks');
    }
    const { rows } = await c.query(
      `INSERT INTO sparks (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
         starts_at, duration_min, ends_at, capacity, join_mode)
       VALUES ($1, $2, $3, $4, ${point(input.lat, input.lng)}, ${point(f.lat, f.lng)}, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        hostId, input.title, input.description, input.category, input.areaLabel, input.venueText,
        input.startsAt, input.durationMin, endsAt, input.capacity, input.joinMode,
      ],
    );
    await c.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [rows[0].id, hostId]);
    return rows[0].id as string;
  });
}

async function lockHostedSpark(c: PoolClient, hostId: string, sparkId: string, now: Date) {
  const { rows } = await c.query('SELECT * FROM sparks WHERE id = $1 FOR UPDATE', [sparkId]);
  const spark = rows[0];
  if (!spark) throw new AppError(404, 'not_found', 'Spark not found');
  if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
  if (spark.status !== 'active' || new Date(spark.ends_at) <= now) {
    throw new AppError(410, 'spark_closed', 'This Spark is cancelled or has ended');
  }
  return spark;
}

export async function updateSpark(
  deps: Deps,
  hostId: string,
  sparkId: string,
  patch: Partial<SparkInput>,
  now = new Date(),
): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockHostedSpark(c, hostId, sparkId, now);

    const startsAt = patch.startsAt ?? new Date(spark.starts_at);
    const durationMin = patch.durationMin ?? spark.duration_min;
    if (patch.startsAt) assertStartWindow(patch.startsAt, now);

    if (patch.capacity !== undefined) {
      const { rows } = await c.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [sparkId]);
      if (patch.capacity < rows[0].n) {
        throw new AppError(422, 'capacity_below_joined', 'Capacity cannot be lower than people already joined');
      }
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    const set = (col: string, val: unknown) => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}`);
    };
    if (patch.title !== undefined) set('title', patch.title);
    if (patch.description !== undefined) set('description', patch.description);
    if (patch.category !== undefined) set('category', patch.category);
    if (patch.areaLabel !== undefined) set('area_label', patch.areaLabel);
    if (patch.venueText !== undefined) set('venue_text', patch.venueText);
    if (patch.joinMode !== undefined) set('join_mode', patch.joinMode);
    if (patch.capacity !== undefined) set('capacity', patch.capacity);
    if (patch.startsAt !== undefined || patch.durationMin !== undefined) {
      set('starts_at', startsAt);
      set('duration_min', durationMin);
      set('ends_at', new Date(startsAt.getTime() + durationMin * 60_000));
    }
    if (patch.lat !== undefined && patch.lng !== undefined) {
      const f = fuzzPoint(patch.lat, patch.lng);
      sets.push(`exact_point = ${point(patch.lat, patch.lng)}`);
      sets.push(`fuzzed_point = ${point(f.lat, f.lng)}`);
    }
    if (sets.length === 0) return;
    sets.push('updated_at = now()');
    vals.push(sparkId);
    await c.query(`UPDATE sparks SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);

    const material =
      patch.startsAt !== undefined || patch.durationMin !== undefined || patch.venueText !== undefined ||
      patch.lat !== undefined || patch.capacity !== undefined || patch.areaLabel !== undefined;
    if (material) {
      const { rows } = await c.query(
        `SELECT user_id FROM joins WHERE spark_id = $1 AND status = 'joined' AND user_id <> $2`,
        [sparkId, hostId],
      );
      for (const r of rows) notify({ userId: r.user_id, type: 'spark_edited', sparkId });
    }
  });
}

export async function cancelSpark(deps: Deps, hostId: string, sparkId: string, now = new Date()): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    await lockHostedSpark(c, hostId, sparkId, now);
    await c.query(`UPDATE sparks SET status = 'cancelled', updated_at = now() WHERE id = $1`, [sparkId]);
    const { rows } = await c.query(
      `SELECT user_id FROM joins WHERE spark_id = $1 AND status IN ('joined','requested') AND user_id <> $2`,
      [sparkId, hostId],
    );
    for (const r of rows) notify({ userId: r.user_id, type: 'spark_cancelled', sparkId });
  });
}
```

(Note: `lat`/`lng` in `point()` are interpolated only after zod has validated them as numbers within the Bengaluru box, and `fuzzPoint` outputs numbers, so there is no injection path.)

- [ ] **Step 5: Implement write routes and register**

`server/src/modules/sparks/routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { createSparkSchema, updateSparkSchema } from './schema';
import { cancelSpark, createSpark, updateSpark } from './service';

export function registerSparkRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/sparks', { preHandler: requireAuth }, async (req, reply) => {
    const input = createSparkSchema.parse(req.body);
    const id = await createSpark(deps, req.userId, input);
    return reply.status(201).send({ id });
  });

  app.patch('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    const patch = updateSparkSchema.parse(req.body);
    await updateSpark(deps, req.userId, (req.params as { id: string }).id, patch);
    return { ok: true };
  });

  app.post('/sparks/:id/cancel', { preHandler: requireAuth }, async (req) => {
    await cancelSpark(deps, req.userId, (req.params as { id: string }).id);
    return { ok: true };
  });
}
```

In `server/src/app.ts` add `import { registerSparkRoutes } from './modules/sparks/routes';` and `registerSparkRoutes(api, deps);` after the notification routes.

- [ ] **Step 6: Run tests**

Run: `cd server && npx vitest run test/sparks.test.ts` — Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server
git commit -m "feat: create, edit, and cancel Sparks with validation"
```

---

### Task 7: Browse nearby and Spark detail (visibility rules)

**Files:**
- Modify: `server/src/modules/sparks/service.ts` (add `listNearby`, `getSpark`), `server/src/modules/sparks/routes.ts`
- Test: `server/test/visibility.test.ts`

**Interfaces:**
- Consumes: `insertSpark`, `Deps`.
- Produces:
  - `interface NearbyQuery { lat: number; lng: number; radiusM: number; category?: Category }`
  - `listNearby(deps: Deps, viewerId: string, q: NearbyQuery): Promise<SparkSummary[]>` where `SparkSummary = { id, title, category, areaLabel, startsAt, endsAt, capacity, joinMode, joinedCount, lat, lng, distanceM }` (lat/lng are the **fuzzed** coordinates).
  - `getSpark(deps: Deps, viewerId: string, sparkId: string): Promise<SparkDetail>` — `SparkDetail = SparkSummary & { description, hostId, hostName, status, myStatus: 'host' | JoinStatus | null, venueText?, exactLat?, exactLng?, members?: {userId, displayName, status}[] }`; `venueText`/`exactLat`/`exactLng` present only for host and joined viewers; `members` only for the host.
  - Routes: `GET /api/sparks?lat&lng&radiusM&category`, `GET /api/sparks/:id`.

- [ ] **Step 1: Write the failing tests**

`server/test/visibility.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const near = '?lat=12.9716&lng=77.5946&radiusM=5000';
const hours = (h: number) => new Date(Date.now() + h * 3_600_000);

describe('browse nearby', () => {
  it('lists active upcoming Sparks sorted by start time, then distance, and never leaks exact data', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Later', startsAt: hours(5) });
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Sooner', startsAt: hours(1) });

    const res = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    expect(res.statusCode).toBe(200);
    const items = res.json();
    expect(items.map((s: { title: string }) => s.title)).toEqual(['Sooner', 'Later']);
    for (const s of items) {
      expect(s).not.toHaveProperty('venueText');
      expect(s).not.toHaveProperty('exactLat');
      expect(s).not.toHaveProperty('exactLng');
    }
    expect(res.body).not.toContain('Third Wave Coffee');
  });

  it('excludes cancelled, ended, out-of-radius, and wrong-category Sparks', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Cancelled', status: 'cancelled' });
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Ended', startsAt: hours(-3), durationMin: 60 });
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Far', lat: 13.2, lng: 77.8 });
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Gaming', category: 'gaming' });
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Study', category: 'study' });

    const all = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    expect(all.json().map((s: { title: string }) => s.title).sort()).toEqual(['Gaming', 'Study']);

    const study = await t.app.inject({ method: 'GET', url: `/api/sparks${near}&category=study`, headers: { cookie: v.cookie } });
    expect(study.json().map((s: { title: string }) => s.title)).toEqual(['Study']);
  });

  it('hides Sparks of blocked users in both directions', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    await insertSpark(t.deps.db, { hostId: a.userId, title: 'Hosted by Asha' });
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [v.userId, a.userId]);
    const r1 = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    expect(r1.json()).toHaveLength(0);

    await t.deps.db.query('DELETE FROM blocks');
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a.userId, v.userId]);
    const r2 = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    expect(r2.json()).toHaveLength(0);
  });

  it('requires sign-in and valid coordinates', async () => {
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks${near}` })).statusCode).toBe(401);
    const v = await t.login('+919876543211', 'Viewer');
    const bad = await t.app.inject({ method: 'GET', url: '/api/sparks?lat=abc&lng=1', headers: { cookie: v.cookie } });
    expect(bad.statusCode).toBe(400);
  });
});

describe('Spark detail', () => {
  it('withholds exact venue and location from non-members, and from requested users', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'requested')`, [id, v.userId]);

    const res = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: v.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().myStatus).toBe('requested');
    expect(res.json()).not.toHaveProperty('venueText');
    expect(res.json()).not.toHaveProperty('exactLat');
    expect(res.body).not.toContain('Third Wave Coffee');
  });

  it('reveals the venue to joined members and to the host, and the member list to the host only', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const m = await t.login('+919876543211', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [id, m.userId]);

    const asMember = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: m.cookie } });
    expect(asMember.json()).toMatchObject({ myStatus: 'joined', venueText: 'Third Wave Coffee, 12th Main' });
    expect(asMember.json().exactLat).toBeCloseTo(12.9716, 4);
    expect(asMember.json()).not.toHaveProperty('members');

    const asHost = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: a.cookie } });
    expect(asHost.json().myStatus).toBe('host');
    expect(asHost.json().venueText).toBe('Third Wave Coffee, 12th Main');
    expect(asHost.json().members.map((x: { displayName: string }) => x.displayName).sort()).toEqual(['Asha', 'Member']);
  });

  it('returns 404 for unknown Sparks and for blocked hosts', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    const missing = await t.app.inject({
      method: 'GET', url: '/api/sparks/00000000-0000-0000-0000-000000000000', headers: { cookie: v.cookie },
    });
    expect(missing.statusCode).toBe(404);

    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a.userId, v.userId]);
    const blocked = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: v.cookie } });
    expect(blocked.statusCode).toBe(404);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/visibility.test.ts` — Expected: FAIL (404 route).

- [ ] **Step 3: Add the read service functions**

Append to `server/src/modules/sparks/service.ts` (add `import type { Category } from './schema';`):
```ts
export interface NearbyQuery {
  lat: number;
  lng: number;
  radiusM: number;
  category?: Category;
}

export interface SparkSummary {
  id: string;
  title: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: string;
  joinedCount: number;
  lat: number;
  lng: number;
  distanceM: number;
}

export type SparkDetail = SparkSummary & {
  description: string;
  hostId: string;
  hostName: string | null;
  status: string;
  myStatus: string | null;
  venueText?: string;
  exactLat?: number;
  exactLng?: number;
  members?: { userId: string; displayName: string | null; status: string }[];
};

const SUMMARY_SQL = `
  s.id, s.title, s.category, s.area_label, s.starts_at, s.ends_at, s.capacity, s.join_mode,
  ST_Y(s.fuzzed_point::geometry) AS lat, ST_X(s.fuzzed_point::geometry) AS lng,
  ST_Distance(s.fuzzed_point, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography) AS distance_m,
  (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined_count`;

const NOT_BLOCKED_SQL = `NOT EXISTS (
  SELECT 1 FROM blocks b
  WHERE (b.blocker_id = $5 AND b.blocked_id = s.host_id) OR (b.blocker_id = s.host_id AND b.blocked_id = $5))`;

function toSummary(r: Record<string, any>): SparkSummary {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    areaLabel: r.area_label,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    capacity: r.capacity,
    joinMode: r.join_mode,
    joinedCount: r.joined_count,
    lat: r.lat,
    lng: r.lng,
    distanceM: Math.round(r.distance_m),
  };
}

export async function listNearby(deps: Deps, viewerId: string, q: NearbyQuery): Promise<SparkSummary[]> {
  const { rows } = await deps.db.query(
    `SELECT ${SUMMARY_SQL}
     FROM sparks s
     WHERE s.status = 'active' AND s.ends_at > now()
       AND ST_DWithin(s.fuzzed_point, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3)
       AND ($4::text IS NULL OR s.category = $4)
       AND ${NOT_BLOCKED_SQL}
     ORDER BY s.starts_at ASC, distance_m ASC
     LIMIT 100`,
    [q.lat, q.lng, q.radiusM, q.category ?? null, viewerId],
  );
  return rows.map(toSummary);
}

export async function getSpark(deps: Deps, viewerId: string, sparkId: string): Promise<SparkDetail> {
  const { rows } = await deps.db.query(
    `SELECT ${SUMMARY_SQL}, s.description, s.host_id, s.status, s.venue_text,
       ST_Y(s.exact_point::geometry) AS exact_lat, ST_X(s.exact_point::geometry) AS exact_lng,
       u.display_name AS host_name,
       (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $5) AS my_join
     FROM sparks s JOIN users u ON u.id = s.host_id
     WHERE s.id = $6 AND ${NOT_BLOCKED_SQL}`,
    [0, 0, 0, null, viewerId, sparkId],
  );
  const r = rows[0];
  if (!r) throw new AppError(404, 'not_found', 'Spark not found');

  const isHost = r.host_id === viewerId;
  const detail: SparkDetail = {
    ...toSummary(r),
    description: r.description,
    hostId: r.host_id,
    hostName: r.host_name,
    status: r.status,
    myStatus: isHost ? 'host' : (r.my_join ?? null),
  };
  if (isHost || r.my_join === 'joined') {
    detail.venueText = r.venue_text ?? undefined;
    if (r.exact_lat !== null) {
      detail.exactLat = r.exact_lat;
      detail.exactLng = r.exact_lng;
    }
  }
  if (isHost) {
    const m = await deps.db.query(
      `SELECT j.user_id, u.display_name, j.status FROM joins j JOIN users u ON u.id = j.user_id
       WHERE j.spark_id = $1 AND j.status IN ('joined','requested') ORDER BY j.created_at`,
      [sparkId],
    );
    detail.members = m.rows.map((x) => ({ userId: x.user_id, displayName: x.display_name, status: x.status }));
  }
  return detail;
}
```

Note: the `distance_m` for the detail query is computed from `(0,0)` placeholders and is meaningless there; the detail response overrides `distanceM` consumers by ignoring it on the client (the detail page never displays distance).

- [ ] **Step 4: Add the read routes**

Add to `server/src/modules/sparks/routes.ts` (import `z` from `zod`, `CATEGORIES` from `./schema`, `getSpark`/`listNearby` from `./service`):
```ts
const nearbySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusM: z.coerce.number().min(100).max(50_000).default(5000),
  category: z.enum(CATEGORIES).optional(),
});
```
and inside `registerSparkRoutes`:
```ts
  app.get('/sparks', { preHandler: requireAuth }, async (req) => {
    const q = nearbySchema.parse(req.query);
    return listNearby(deps, req.userId, q);
  });

  app.get('/sparks/:id', { preHandler: requireAuth }, async (req) => {
    return getSpark(deps, req.userId, (req.params as { id: string }).id);
  });
```

- [ ] **Step 5: Run tests**

Run: `cd server && npx vitest run test/visibility.test.ts test/sparks.test.ts` — Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server
git commit -m "feat: browse nearby Sparks and detail with server-side privacy"
```

---

### Task 8: Joining, approvals, leaving, removal (capacity-safe)

**Files:**
- Create: `server/src/modules/joins/service.ts`, `server/src/modules/joins/routes.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/joins.test.ts`

**Interfaces:**
- Consumes: `withNotifications`, `AppError`, `Deps`.
- Produces:
  - `joinSpark(deps, userId, sparkId, now?): Promise<{ status: 'joined' | 'requested' }>`
  - `leaveSpark(deps, userId, sparkId): Promise<void>` (host cannot leave → 422 `host_cannot_leave`)
  - `decideRequest(deps, hostId, sparkId, userId, accept: boolean): Promise<void>`
  - `removeMember(deps, hostId, sparkId, userId): Promise<void>`
  - Routes: `POST /api/sparks/:id/join`, `POST /api/sparks/:id/leave`, `POST /api/sparks/:id/requests/:userId/accept`, `POST /api/sparks/:id/requests/:userId/decline`, `DELETE /api/sparks/:id/members/:userId`.

- [ ] **Step 1: Write the failing tests**

`server/test/joins.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { joinSpark } from '../src/modules/joins/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const post = (cookie: string, url: string) => t.app.inject({ method: 'POST', url, headers: { cookie } });
const del = (cookie: string, url: string) => t.app.inject({ method: 'DELETE', url, headers: { cookie } });
const statusOf = async (sparkId: string, userId: string) =>
  (await t.deps.db.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;

describe('instant join', () => {
  it('joins, notifies the host, and is idempotent', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });

    const r1 = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r1.statusCode).toBe(200);
    expect(r1.json().status).toBe('joined');
    const r2 = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r2.json().status).toBe('joined');

    const n = await t.deps.db.query(`SELECT user_id, type FROM notifications`);
    expect(n.rows).toEqual([{ user_id: h.userId, type: 'member_joined' }]);
  });

  it('returns 409 when full', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, capacity: 2 });
    const first = await t.login('+919876543212', 'First');
    await post(first.cookie, `/api/sparks/${id}/join`);
    const res = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('spark_full');
  });

  it('never exceeds capacity under concurrent joins', async () => {
    const h = await t.login('+919876543210', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, capacity: 4 });
    const users = await Promise.all(
      Array.from({ length: 12 }, (_, i) => t.login(`+9198765432${String(20 + i)}`, `U${i}`)),
    );
    const results = await Promise.allSettled(users.map((u) => joinSpark(t.deps, u.userId, id)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3); // host holds 1 of 4
    const { rows } = await t.deps.db.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [id]);
    expect(rows[0].n).toBe(4);
  });

  it('returns 410 for cancelled Sparks and after the 15-minute grace window', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const cancelled = await insertSpark(t.deps.db, { hostId: h.userId, status: 'cancelled' });
    expect((await post(u.cookie, `/api/sparks/${cancelled}/join`)).statusCode).toBe(410);

    const startsAt = new Date(Date.now() + 3_600_000);
    const id = await insertSpark(t.deps.db, { hostId: h.userId, startsAt });
    await expect(joinSpark(t.deps, u.userId, id, new Date(startsAt.getTime() + 14 * 60_000))).resolves.toMatchObject({ status: 'joined' });
    const late = await t.login('+919876543213', 'Late');
    await expect(joinSpark(t.deps, late.userId, id, new Date(startsAt.getTime() + 16 * 60_000))).rejects.toMatchObject({ status: 410 });
  });

  it('returns 404 when the host and user have a block between them', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [h.userId, u.userId]);
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(404);
  });
});

describe('approval join', () => {
  it('creates a request, then the host accepts and the user is notified', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });

    const r = await post(u.cookie, `/api/sparks/${id}/join`);
    expect(r.json().status).toBe('requested');
    expect(await statusOf(id, u.userId)).toBe('requested');

    const forbidden = await post(u.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(forbidden.statusCode).toBe(403);

    const ok = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(ok.statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('joined');

    const types = (await t.deps.db.query(`SELECT user_id, type FROM notifications ORDER BY created_at`)).rows;
    expect(types).toEqual([
      { user_id: h.userId, type: 'join_requested' },
      { user_id: u.userId, type: 'request_accepted' },
    ]);
  });

  it('declines a request, notifies the user, and blocks re-requesting', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });
    await post(u.cookie, `/api/sparks/${id}/join`);
    await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/decline`);
    expect(await statusOf(id, u.userId)).toBe('declined');
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(403);
  });

  it('refuses to accept when the Spark filled up in the meantime', async () => {
    const h = await t.login('+919876543210', 'Host');
    const a = await t.login('+919876543211', 'A');
    const b = await t.login('+919876543212', 'B');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval', capacity: 2 });
    await post(a.cookie, `/api/sparks/${id}/join`);
    await post(b.cookie, `/api/sparks/${id}/join`);
    expect((await post(h.cookie, `/api/sparks/${id}/requests/${a.userId}/accept`)).statusCode).toBe(200);
    const res = await post(h.cookie, `/api/sparks/${id}/requests/${b.userId}/accept`);
    expect(res.statusCode).toBe(409);
  });

  it('only accepts requests that are actually pending', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId, joinMode: 'approval' });
    const res = await post(h.cookie, `/api/sparks/${id}/requests/${u.userId}/accept`);
    expect(res.statusCode).toBe(404);
  });
});

describe('leave and remove', () => {
  it('lets a member leave and rejoin, but not the host', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await post(u.cookie, `/api/sparks/${id}/join`);
    expect((await post(u.cookie, `/api/sparks/${id}/leave`)).statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('left');
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).json().status).toBe('joined');

    const hostLeave = await post(h.cookie, `/api/sparks/${id}/leave`);
    expect(hostLeave.statusCode).toBe(422);
    expect(hostLeave.json().code).toBe('host_cannot_leave');
  });

  it('lets the host remove a member, notifies them, and prevents rejoining', async () => {
    const h = await t.login('+919876543210', 'Host');
    const u = await t.login('+919876543211', 'User');
    const id = await insertSpark(t.deps.db, { hostId: h.userId });
    await post(u.cookie, `/api/sparks/${id}/join`);

    expect((await del(u.cookie, `/api/sparks/${id}/members/${u.userId}`)).statusCode).toBe(403);
    expect((await del(h.cookie, `/api/sparks/${id}/members/${u.userId}`)).statusCode).toBe(200);
    expect(await statusOf(id, u.userId)).toBe('removed');
    const n = await t.deps.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'removed_from_spark'`, [u.userId]);
    expect(n.rowCount).toBe(1);
    expect((await post(u.cookie, `/api/sparks/${id}/join`)).statusCode).toBe(403);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/joins.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement the service**

`server/src/modules/joins/service.ts`:
```ts
import type { PoolClient } from 'pg';
import { AppError } from '../../errors';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';

const JOIN_GRACE_MS = 15 * 60_000;

async function lockSpark(c: PoolClient, sparkId: string) {
  const { rows } = await c.query('SELECT * FROM sparks WHERE id = $1 FOR UPDATE', [sparkId]);
  if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
  return rows[0];
}

async function isBlockedEitherWay(c: PoolClient, a: string, b: string): Promise<boolean> {
  const { rowCount } = await c.query(
    `SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
    [a, b],
  );
  return (rowCount ?? 0) > 0;
}

async function joinedCount(c: PoolClient, sparkId: string): Promise<number> {
  const { rows } = await c.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [sparkId]);
  return rows[0].n;
}

const upsertJoin = (c: PoolClient, sparkId: string, userId: string, status: string) =>
  c.query(
    `INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, $3)
     ON CONFLICT (spark_id, user_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
    [sparkId, userId, status],
  );

export async function joinSpark(
  deps: Deps,
  userId: string,
  sparkId: string,
  now = new Date(),
): Promise<{ status: 'joined' | 'requested' }> {
  return withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (await isBlockedEitherWay(c, userId, spark.host_id)) throw new AppError(404, 'not_found', 'Spark not found');
    if (spark.status !== 'active' || now.getTime() > new Date(spark.starts_at).getTime() + JOIN_GRACE_MS) {
      throw new AppError(410, 'join_closed', 'This Spark is no longer open to join');
    }

    const existing = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
    if (existing === 'joined' || existing === 'requested') return { status: existing };
    if (existing === 'removed' || existing === 'declined') {
      throw new AppError(403, 'join_forbidden', 'You cannot join this Spark');
    }

    if (spark.join_mode === 'approval') {
      await upsertJoin(c, sparkId, userId, 'requested');
      notify({ userId: spark.host_id, type: 'join_requested', sparkId });
      return { status: 'requested' as const };
    }

    if ((await joinedCount(c, sparkId)) >= spark.capacity) throw new AppError(409, 'spark_full', 'This Spark is full');
    await upsertJoin(c, sparkId, userId, 'joined');
    notify({ userId: spark.host_id, type: 'member_joined', sparkId });
    return { status: 'joined' as const };
  });
}

export async function leaveSpark(deps: Deps, userId: string, sparkId: string): Promise<void> {
  await withNotifications(deps, async (c) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id === userId) throw new AppError(422, 'host_cannot_leave', 'Hosts can cancel the Spark instead');
    await c.query(
      `UPDATE joins SET status = 'left', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested')`,
      [sparkId, userId],
    );
  });
}

export async function decideRequest(
  deps: Deps,
  hostId: string,
  sparkId: string,
  userId: string,
  accept: boolean,
): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    const cur = (await c.query('SELECT status FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId])).rows[0]?.status;
    if (cur !== 'requested') throw new AppError(404, 'not_found', 'No pending request from this user');

    if (accept) {
      if ((await joinedCount(c, sparkId)) >= spark.capacity) throw new AppError(409, 'spark_full', 'This Spark is full');
      await upsertJoin(c, sparkId, userId, 'joined');
      notify({ userId, type: 'request_accepted', sparkId });
    } else {
      await upsertJoin(c, sparkId, userId, 'declined');
      notify({ userId, type: 'request_declined', sparkId });
    }
  });
}

export async function removeMember(deps: Deps, hostId: string, sparkId: string, userId: string): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockSpark(c, sparkId);
    if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
    if (userId === hostId) throw new AppError(422, 'host_cannot_leave', 'Hosts cannot remove themselves');
    const res = await c.query(
      `UPDATE joins SET status = 'removed', updated_at = now() WHERE spark_id = $1 AND user_id = $2 AND status IN ('joined','requested')`,
      [sparkId, userId],
    );
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Member not found');
    notify({ userId, type: 'removed_from_spark', sparkId });
  });
}
```

- [ ] **Step 4: Implement the routes and register**

`server/src/modules/joins/routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { decideRequest, joinSpark, leaveSpark, removeMember } from './service';

type P = { id: string; userId?: string };

export function registerJoinRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/sparks/:id/join', { preHandler: requireAuth }, async (req) =>
    joinSpark(deps, req.userId, (req.params as P).id),
  );
  app.post('/sparks/:id/leave', { preHandler: requireAuth }, async (req) => {
    await leaveSpark(deps, req.userId, (req.params as P).id);
    return { ok: true };
  });
  app.post('/sparks/:id/requests/:userId/accept', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await decideRequest(deps, req.userId, p.id, p.userId, true);
    return { ok: true };
  });
  app.post('/sparks/:id/requests/:userId/decline', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await decideRequest(deps, req.userId, p.id, p.userId, false);
    return { ok: true };
  });
  app.delete('/sparks/:id/members/:userId', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await removeMember(deps, req.userId, p.id, p.userId);
    return { ok: true };
  });
}
```

In `server/src/app.ts` add `import { registerJoinRoutes } from './modules/joins/routes';` and `registerJoinRoutes(api, deps);` after the Spark routes.

- [ ] **Step 5: Run tests**

Run: `cd server && npx vitest run test/joins.test.ts` — Expected: PASS, including the concurrency test.

- [ ] **Step 6: Commit**

```bash
git add server
git commit -m "feat: join, approve, leave, and remove with row-locked capacity"
```

---

### Task 9: Safety (reports, blocks, admin queue)

**Files:**
- Create: `server/src/modules/safety/routes.ts`
- Modify: `server/src/app.ts`
- Test: `server/test/safety.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `requireAdmin(db)`.
- Produces: `registerSafetyRoutes(app, deps)`: `POST /api/reports`, `POST /api/blocks`, `DELETE /api/blocks/:userId`, `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`.

- [ ] **Step 1: Write the failing tests**

`server/test/safety.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('safety', () => {
  it('lets a user report a Spark and a user', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: a.userId });
    const r1 = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'spark', targetId: id, reason: 'Looks like a scam' },
    });
    const r2 = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: a.userId, reason: 'Harassment' },
    });
    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(201);
    expect((await t.deps.db.query('SELECT 1 FROM reports')).rowCount).toBe(2);
  });

  it('rejects reports with an empty reason or a missing target', async () => {
    const v = await t.login('+919876543211', 'Viewer');
    const empty = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: v.userId, reason: '' },
    });
    expect(empty.statusCode).toBe(400);
    const missing = await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'spark', targetId: '00000000-0000-0000-0000-000000000000', reason: 'x' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('blocks and unblocks a user, and refuses self-blocks', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const v = await t.login('+919876543211', 'Viewer');
    expect((await t.app.inject({ method: 'POST', url: '/api/blocks', headers: { cookie: v.cookie }, payload: { userId: a.userId } })).statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT 1 FROM blocks')).rowCount).toBe(1);
    expect((await t.app.inject({ method: 'DELETE', url: `/api/blocks/${a.userId}`, headers: { cookie: v.cookie } })).statusCode).toBe(200);
    expect((await t.deps.db.query('SELECT 1 FROM blocks')).rowCount).toBe(0);
    const self = await t.app.inject({ method: 'POST', url: '/api/blocks', headers: { cookie: v.cookie }, payload: { userId: v.userId } });
    expect(self.statusCode).toBe(422);
  });

  it('shows the report queue only to admins and lets them resolve reports', async () => {
    const admin = await t.login('+919000000001', 'Admin');
    const v = await t.login('+919876543211', 'Viewer');
    await t.app.inject({
      method: 'POST', url: '/api/reports', headers: { cookie: v.cookie },
      payload: { targetType: 'user', targetId: admin.userId, reason: 'Spam' },
    });

    expect((await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: v.cookie } })).statusCode).toBe(403);

    const list = await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: admin.cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).toMatchObject({ reason: 'Spam', status: 'open', reporterName: 'Viewer' });

    const patch = await t.app.inject({
      method: 'PATCH', url: `/api/admin/reports/${list.json()[0].id}`, headers: { cookie: admin.cookie },
      payload: { status: 'reviewed' },
    });
    expect(patch.statusCode).toBe(200);
    const after = await t.app.inject({ method: 'GET', url: '/api/admin/reports?status=open', headers: { cookie: admin.cookie } });
    expect(after.json()).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/safety.test.ts` — Expected: FAIL (404 route).

- [ ] **Step 3: Implement the routes and register**

`server/src/modules/safety/routes.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../errors';
import { requireAdmin, requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';

const reportSchema = z.object({
  targetType: z.enum(['spark', 'user']),
  targetId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});
const blockSchema = z.object({ userId: z.string().uuid() });
const statusSchema = z.object({ status: z.enum(['reviewed', 'dismissed']) });
const listSchema = z.object({ status: z.enum(['open', 'reviewed', 'dismissed']).default('open') });

export function registerSafetyRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/reports', { preHandler: requireAuth }, async (req, reply) => {
    const r = reportSchema.parse(req.body);
    const table = r.targetType === 'spark' ? 'sparks' : 'users';
    const found = await deps.db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [r.targetId]);
    if (found.rowCount === 0) throw new AppError(404, 'not_found', 'Target not found');
    await deps.db.query(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES ($1, $2, $3, $4)',
      [req.userId, r.targetType, r.targetId, r.reason],
    );
    return reply.status(201).send({ ok: true });
  });

  app.post('/blocks', { preHandler: requireAuth }, async (req) => {
    const { userId } = blockSchema.parse(req.body);
    if (userId === req.userId) throw new AppError(422, 'invalid_block', 'You cannot block yourself');
    const found = await deps.db.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (found.rowCount === 0) throw new AppError(404, 'not_found', 'User not found');
    await deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.userId, userId]);
    return { ok: true };
  });

  app.delete('/blocks/:userId', { preHandler: requireAuth }, async (req) => {
    await deps.db.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [
      req.userId,
      (req.params as { userId: string }).userId,
    ]);
    return { ok: true };
  });

  const admin = requireAdmin(deps.db);

  app.get('/admin/reports', { preHandler: admin }, async (req) => {
    const { status } = listSchema.parse(req.query);
    const { rows } = await deps.db.query(
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, u.display_name AS reporter_name
       FROM reports r JOIN users u ON u.id = r.reporter_id
       WHERE r.status = $1 ORDER BY r.created_at ASC LIMIT 200`,
      [status],
    );
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
      reporterName: r.reporter_name,
    }));
  });

  app.patch('/admin/reports/:id', { preHandler: admin }, async (req) => {
    const { status } = statusSchema.parse(req.body);
    const res = await deps.db.query('UPDATE reports SET status = $1 WHERE id = $2', [
      status,
      (req.params as { id: string }).id,
    ]);
    if (res.rowCount === 0) throw new AppError(404, 'not_found', 'Report not found');
    return { ok: true };
  });
}
```

In `server/src/app.ts` add `import { registerSafetyRoutes } from './modules/safety/routes';` and `registerSafetyRoutes(api, deps);`.

- [ ] **Step 4: Run tests**

Run: `cd server && npx vitest run test/safety.test.ts` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat: reports, blocks, and admin review queue"
```

---

### Task 10: Retention job and full server run

**Files:**
- Create: `server/src/jobs/retention.ts`
- Modify: `server/src/server.ts`
- Test: `server/test/retention.test.ts`

**Interfaces:**
- Produces: `purgeExactLocations(db: Db, now?: Date): Promise<number>` (returns rows cleared); `startRetentionJob(db: Db): NodeJS.Timeout`.

- [ ] **Step 1: Write the failing test**

`server/test/retention.test.ts`:
```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { purgeExactLocations } from '../src/jobs/retention';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

describe('retention', () => {
  it('clears exact location and venue only for Sparks that ended over 30 days ago', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const old = await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(31) });
    const recent = await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(10) });
    const upcoming = await insertSpark(t.deps.db, { hostId: a.userId });

    const cleared = await purgeExactLocations(t.deps.db);
    expect(cleared).toBe(1);

    const { rows } = await t.deps.db.query('SELECT id, exact_point IS NULL AS no_point, venue_text IS NULL AS no_venue FROM sparks');
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by[old]).toMatchObject({ no_point: true, no_venue: true });
    expect(by[recent]).toMatchObject({ no_point: false, no_venue: false });
    expect(by[upcoming]).toMatchObject({ no_point: false, no_venue: false });
  });

  it('is idempotent', async () => {
    const a = await t.login('+919876543210', 'Asha');
    await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(40) });
    expect(await purgeExactLocations(t.deps.db)).toBe(1);
    expect(await purgeExactLocations(t.deps.db)).toBe(0);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd server && npx vitest run test/retention.test.ts` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`server/src/jobs/retention.ts`:
```ts
import type { Db } from '../db';

export async function purgeExactLocations(db: Db, now = new Date()): Promise<number> {
  const res = await db.query(
    `UPDATE sparks SET exact_point = NULL, venue_text = NULL
     WHERE ends_at < $1::timestamptz - interval '30 days'
       AND (exact_point IS NOT NULL OR venue_text IS NOT NULL)`,
    [now],
  );
  return res.rowCount ?? 0;
}

export function startRetentionJob(db: Db): NodeJS.Timeout {
  const run = () => purgeExactLocations(db).catch((err) => console.error('retention job failed', err));
  void run();
  return setInterval(run, 24 * 3_600_000);
}
```

In `server/src/server.ts`, add `import { startRetentionJob } from './jobs/retention';` and, after `app.listen(...)`:
```ts
startRetentionJob(deps.db);
```

- [ ] **Step 4: Run the whole server suite and typecheck**

Run: `cd server && npx vitest run && npm run typecheck`
Expected: all suites PASS; typecheck exits 0.

- [ ] **Step 5: Commit**

```bash
git add server
git commit -m "feat: nightly purge of exact locations after 30 days"
```

---

## Phase B — PWA frontend

### Task 11: Web scaffold, PWA shell, service worker with push

**Files:**
- Create: `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/styles.css`, `web/src/sw.ts`, `web/public/icon-192.png`, `web/public/icon-512.png`
- Test: `web/src/App.test.tsx`

**Interfaces:**
- Produces: `<App />` rendering a router shell with routes `/login`, `/`, `/create`, `/sparks/:id`, `/inbox` (pages added in later tasks; this task renders placeholders). Service worker handles `push` and `notificationclick`.

- [ ] **Step 1: Create the package and config files**

`web/package.json`:
```json
{
  "name": "spark-web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "e2e": "playwright test"
  },
  "dependencies": {
    "leaflet": "^1.9.4",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-leaflet": "^4.2.1",
    "react-router-dom": "^6.26.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.46.0",
    "@testing-library/jest-dom": "^6.4.8",
    "@testing-library/react": "^16.0.0",
    "@testing-library/user-event": "^14.5.2",
    "@types/leaflet": "^1.9.12",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    "jsdom": "^24.1.1",
    "typescript": "^5.5.0",
    "vite": "^5.4.0",
    "vite-plugin-pwa": "^0.20.0",
    "vitest": "^2.0.0",
    "workbox-precaching": "^7.1.0"
  }
}
```

`web/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable", "WebWorker"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client", "vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["src", "e2e"]
}
```

`web/vite.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      manifest: {
        name: 'Spark',
        short_name: 'Spark',
        description: 'Find and host small, local Sparks near you.',
        theme_color: '#f59e0b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      devOptions: { enabled: true, type: 'module' },
    }),
  ],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'], exclude: ['e2e/**', 'node_modules/**'] },
});
```

`web/src/test-setup.ts`:
```ts
import '@testing-library/jest-dom/vitest';
```

`web/index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#f59e0b" />
    <link rel="apple-touch-icon" href="/icon-192.png" />
    <title>Spark</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Generate placeholder icons (solid amber squares) so the manifest is valid:
Run: `cd web && mkdir -p public && python3 -c "import zlib,struct
def png(n,p):
    raw=b''.join(b'\x00'+bytes([245,158,11])*n for _ in range(n))
    def ch(t,d): c=struct.pack('>I',len(d))+t+d; return c+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    open(p,'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw))+ch(b'IEND',b''))
png(192,'public/icon-192.png'); png(512,'public/icon-512.png')"`
Expected: both PNG files exist.

Run: `cd web && npm install` — Expected: installs without errors.

- [ ] **Step 2: Write the failing test**

`web/src/App.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from './App';

describe('AppRoutes', () => {
  it('shows the login placeholder at /login', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('shows a not-found message for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/nope']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `cd web && npx vitest run src/App.test.tsx` — Expected: FAIL, `./App` has no export `AppRoutes`.

- [ ] **Step 4: Implement shell, entry, styles, and service worker**

`web/src/App.tsx`:
```tsx
import { Route, Routes } from 'react-router-dom';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<h1>Sign in</h1>} />
      <Route path="/" element={<h1>Sparks near you</h1>} />
      <Route path="*" element={<p>Page not found</p>} />
    </Routes>
  );
}
```

`web/src/main.tsx`:
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { AppRoutes } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  </StrictMode>,
);
```

`web/src/styles.css`:
```css
:root { --amber: #f59e0b; --ink: #1f2937; --muted: #6b7280; --line: #e5e7eb; --bg: #ffffff; --card: #fafafa; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--ink); background: var(--bg); }
.page { max-width: 640px; margin: 0 auto; padding: 16px; padding-bottom: 88px; }
h1 { font-size: 1.4rem; margin: 0 0 12px; }
button, .btn { background: var(--amber); color: #111; border: 0; border-radius: 10px; padding: 12px 16px; font-size: 1rem; font-weight: 600; cursor: pointer; min-height: 44px; }
button.secondary { background: transparent; border: 1px solid var(--line); color: var(--ink); }
button.danger { background: #dc2626; color: #fff; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
input, select, textarea { width: 100%; font-size: 1rem; padding: 12px; border: 1px solid var(--line); border-radius: 10px; margin-top: 4px; }
label { display: block; margin: 12px 0; font-size: 0.9rem; color: var(--muted); }
.card { border: 1px solid var(--line); background: var(--card); border-radius: 12px; padding: 12px; margin: 8px 0; display: block; color: inherit; text-decoration: none; }
.chip { display: inline-block; padding: 2px 8px; border-radius: 999px; background: #fef3c7; font-size: 0.8rem; margin-right: 6px; }
.error { color: #b91c1c; margin: 8px 0; }
.muted { color: var(--muted); font-size: 0.9rem; }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.tabbar { position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-around; background: #fff; border-top: 1px solid var(--line); padding: 8px 0 calc(8px + env(safe-area-inset-bottom)); }
.tabbar a { color: var(--ink); text-decoration: none; padding: 8px 16px; position: relative; }
.badge { position: absolute; top: 0; right: 4px; background: #dc2626; color: #fff; border-radius: 999px; font-size: 0.7rem; padding: 1px 6px; }
.map { height: 260px; border-radius: 12px; overflow: hidden; margin-bottom: 12px; }
```

`web/src/sw.ts`:
```ts
/// <reference lib="webworker" />
import { precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? { title: 'Spark' };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      icon: '/icon-192.png',
      data: { sparkId: data.sparkId },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const sparkId = event.notification.data?.sparkId;
  const url = sparkId ? `/sparks/${sparkId}` : '/inbox';
  event.waitUntil(self.clients.openWindow(url));
});
```

- [ ] **Step 5: Run tests and build**

Run: `cd web && npx vitest run && npm run build`
Expected: tests PASS; build succeeds and emits `dist/sw.js` and `dist/manifest.webmanifest`.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat: PWA shell with manifest and push-capable service worker"
```

---

### Task 12: API client, auth context, and login screen

**Files:**
- Create: `web/src/api.ts`, `web/src/auth.tsx`, `web/src/pages/Login.tsx`
- Modify: `web/src/App.tsx`, `web/src/main.tsx`
- Test: `web/src/pages/Login.test.tsx`

**Interfaces:**
- Produces:
  - `api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>` — prefixes `/api`, sends cookies, throws `ApiError { status: number; code: string; message: string }`.
  - `AuthProvider`, `useAuth(): { user: User | null; loading: boolean; refresh(): Promise<void>; logout(): Promise<void> }` with `User = { userId: string; phone: string; displayName: string | null; isAdmin: boolean }`.
  - `<RequireAuth>` wrapper redirecting to `/login`; `<Login />` page.

- [ ] **Step 1: Write the failing test**

`web/src/pages/Login.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Login } from './Login';
import * as authModule from '../auth';

const refresh = vi.fn().mockResolvedValue(undefined);
vi.spyOn(authModule, 'useAuth').mockReturnValue({ user: null, loading: false, refresh, logout: vi.fn() });

function mockFetch(responses: Array<{ status: number; body: unknown }>) {
  const fn = vi.fn();
  for (const r of responses) {
    fn.mockResolvedValueOnce(new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } }));
  }
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('Login', () => {
  it('requests an OTP, then verifies it with a display name', async () => {
    const fetchFn = mockFetch([
      { status: 200, body: { ok: true } },
      { status: 400, body: { code: 'name_required', message: 'Choose a display name to continue' } },
      { status: 200, body: { userId: 'u1' } },
    ]);
    render(<MemoryRouter><Login /></MemoryRouter>);

    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await screen.findByLabelText(/6-digit code/i);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ phone: '+919876543210' });

    await userEvent.type(screen.getByLabelText(/6-digit code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    await screen.findByLabelText(/display name/i);

    await userEvent.type(screen.getByLabelText(/display name/i), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchFn.mock.calls[2][1].body)).toEqual({ phone: '+919876543210', code: '123456', displayName: 'Asha' });
  });

  it('shows an error for an invalid code', async () => {
    mockFetch([
      { status: 200, body: { ok: true } },
      { status: 400, body: { code: 'otp_invalid', message: 'That code is not valid' } },
    ]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '000000');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(await screen.findByText(/that code is not valid/i)).toBeInTheDocument();
  });

  it('rejects a malformed number without calling the API', async () => {
    const fetchFn = mockFetch([]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText(/mobile number/i), '12345');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    expect(await screen.findByText(/valid 10-digit/i)).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx vitest run src/pages/Login.test.tsx` — Expected: FAIL, modules not found.

- [ ] **Step 3: Implement the API client and auth context**

`web/src/api.ts`:
```ts
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    credentials: 'include',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.code ?? 'error', data.message ?? 'Something went wrong');
  return data as T;
}
```

`web/src/auth.tsx`:
```tsx
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { api, ApiError } from './api';

export interface User {
  userId: string;
  phone: string;
  displayName: string | null;
  isAdmin: boolean;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  refresh(): Promise<void>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthState>({ user: null, loading: true, refresh: async () => {}, logout: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>('/me'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setUser(null);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST', body: {} });
    setUser(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ user, loading, refresh, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="page muted">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
```

- [ ] **Step 4: Implement the Login page**

`web/src/pages/Login.tsx`:
```tsx
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';

export function Login() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [digits, setDigits] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [needsName, setNeedsName] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = `+91${digits}`;

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Enter a valid 10-digit Indian mobile number');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/otp/request', { body: { phone } });
      setStep('code');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code');
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/auth/otp/verify', { body: { phone, code, ...(name ? { displayName: name } : {}) } });
      await refresh();
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'name_required') setNeedsName(true);
      else setError(err instanceof ApiError ? err.message : 'Could not verify the code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>Sign in</h1>
      {step === 'phone' ? (
        <form onSubmit={sendCode}>
          <label>
            Mobile number
            <input inputMode="numeric" autoComplete="tel-national" maxLength={10} value={digits}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} placeholder="9876543210" />
          </label>
          <button disabled={busy}>Send code</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p className="muted">We sent a code to +91 {digits}.</p>
          <label>
            6-digit code
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          {needsName && (
            <label>
              Display name
              <input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <button disabled={busy}>Verify</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
```

- [ ] **Step 5: Wire into App and main**

`web/src/App.tsx`:
```tsx
import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { Login } from './pages/Login';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<RequireAuth><h1 className="page">Sparks near you</h1></RequireAuth>} />
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
```

In `web/src/main.tsx` wrap `<AppRoutes />` with `<AuthProvider>` (`import { AuthProvider } from './auth';`).

Update `web/src/App.test.tsx`: the `/login` test still finds the "Sign in" heading; the not-found test is unchanged. Both render `AppRoutes` without `AuthProvider`; `Login` calls `useAuth` which returns the default context, so they still pass.

- [ ] **Step 6: Run tests**

Run: `cd web && npx vitest run` — Expected: PASS (Login: 3, App: 2).

- [ ] **Step 7: Commit**

```bash
git add web
git commit -m "feat: API client, auth context, and OTP login screen"
```

---

### Task 13: Browse screen (map + list, filters, nav)

**Files:**
- Create: `web/src/format.ts`, `web/src/components/SparkCard.tsx`, `web/src/components/SparkMap.tsx`, `web/src/pages/Browse.tsx`, `web/src/components/Layout.tsx`
- Modify: `web/src/App.tsx`
- Test: `web/src/format.test.ts`, `web/src/components/SparkCard.test.tsx`

**Interfaces:**
- Produces:
  - `format.ts`: `formatStart(iso: string, now?: Date): string` (e.g. "Today 6:30 PM", "Tomorrow 7:00 AM", "Fri 12 Dec, 7:00 AM"), `formatDistance(m: number): string` ("350 m", "1.2 km"), `CATEGORY_LABELS: Record<string,string>`, `NEIGHBOURHOODS: {name, lat, lng}[]` (Bengaluru fallback list).
  - `SparkSummary` TS type mirroring the API (`id,title,category,areaLabel,startsAt,endsAt,capacity,joinMode,joinedCount,lat,lng,distanceM`).
  - `<SparkCard spark={SparkSummary} />`, `<SparkMap center sparks />`, `<Browse />`, `<Layout>` with bottom tab bar (Browse, Create, Inbox with unread badge).

- [ ] **Step 1: Write the failing tests**

`web/src/format.test.ts`:
```ts
import { formatDistance, formatStart, NEIGHBOURHOODS } from './format';

describe('formatDistance', () => {
  it('uses metres under 1 km and one-decimal km above', () => {
    expect(formatDistance(350)).toBe('350 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1200)).toBe('1.2 km');
  });
});

describe('formatStart', () => {
  const now = new Date('2026-11-10T09:00:00+05:30');
  it('labels today, tomorrow, and later dates', () => {
    expect(formatStart('2026-11-10T18:30:00+05:30', now)).toMatch(/^Today 6:30 PM$/);
    expect(formatStart('2026-11-11T07:00:00+05:30', now)).toMatch(/^Tomorrow 7:00 AM$/);
    expect(formatStart('2026-11-13T07:00:00+05:30', now)).toMatch(/^Fri 13 Nov, 7:00 AM$/);
  });
});

describe('NEIGHBOURHOODS', () => {
  it('all fall inside the Bengaluru bounds', () => {
    for (const n of NEIGHBOURHOODS) {
      expect(n.lat).toBeGreaterThanOrEqual(12.7);
      expect(n.lat).toBeLessThanOrEqual(13.25);
      expect(n.lng).toBeGreaterThanOrEqual(77.35);
      expect(n.lng).toBeLessThanOrEqual(77.85);
    }
  });
});
```

`web/src/components/SparkCard.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SparkCard } from './SparkCard';

const spark = {
  id: 's1', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park',
  startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(),
  capacity: 6, joinMode: 'approval', joinedCount: 2, lat: 12.97, lng: 77.59, distanceM: 1200,
};

describe('SparkCard', () => {
  it('shows the key facts and links to the detail page', () => {
    render(<MemoryRouter><SparkCard spark={spark} /></MemoryRouter>);
    expect(screen.getByText('Morning yoga')).toBeInTheDocument();
    expect(screen.getByText(/Cubbon Park/)).toBeInTheDocument();
    expect(screen.getByText('1.2 km')).toBeInTheDocument();
    expect(screen.getByText('2/6 joined')).toBeInTheDocument();
    expect(screen.getByText('Fitness')).toBeInTheDocument();
    expect(screen.getByText(/approval/i)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/sparks/s1');
  });

  it('marks a full Spark', () => {
    render(<MemoryRouter><SparkCard spark={{ ...spark, joinedCount: 6 }} /></MemoryRouter>);
    expect(screen.getByText(/full/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx vitest run src/format.test.ts src/components/SparkCard.test.tsx` — Expected: FAIL, modules not found.

- [ ] **Step 3: Implement format helpers and the card**

`web/src/format.ts`:
```ts
export interface SparkSummary {
  id: string;
  title: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: string;
  joinedCount: number;
  lat: number;
  lng: number;
  distanceM: number;
}

export const CATEGORY_LABELS: Record<string, string> = {
  study: 'Study',
  fitness: 'Fitness',
  cowork: 'Co-work',
  hobby: 'Hobby',
  gaming: 'Gaming',
  volunteer: 'Volunteer',
};

export const NEIGHBOURHOODS = [
  { name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
  { name: 'HSR Layout', lat: 12.9116, lng: 77.6474 },
  { name: 'Jayanagar', lat: 12.925, lng: 77.5938 },
  { name: 'Whitefield', lat: 12.9698, lng: 77.7499 },
  { name: 'Malleshwaram', lat: 13.0035, lng: 77.5703 },
  { name: 'MG Road / Cubbon Park', lat: 12.9716, lng: 77.5946 },
];

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function formatStart(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  if (dayKey(d) === dayKey(now)) return `Today ${time}`;
  if (dayKey(d) === dayKey(tomorrow)) return `Tomorrow ${time}`;
  const date = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return `${date}, ${time}`;
}
```

`web/src/components/SparkCard.tsx`:
```tsx
import { Link } from 'react-router-dom';
import { CATEGORY_LABELS, formatDistance, formatStart, type SparkSummary } from '../format';

export function SparkCard({ spark }: { spark: SparkSummary }) {
  const full = spark.joinedCount >= spark.capacity;
  return (
    <Link className="card" to={`/sparks/${spark.id}`}>
      <div className="row">
        <span className="chip">{CATEGORY_LABELS[spark.category] ?? spark.category}</span>
        <span className="muted">{formatStart(spark.startsAt)}</span>
      </div>
      <strong>{spark.title}</strong>
      <div className="muted">
        {spark.areaLabel} · <span>{formatDistance(spark.distanceM)}</span>
      </div>
      <div className="muted">
        <span>{spark.joinedCount}/{spark.capacity} joined</span>
        {full && ' · Full'}
        {spark.joinMode === 'approval' && ' · Host approval'}
      </div>
    </Link>
  );
}
```

- [ ] **Step 4: Run tests**

Run: `cd web && npx vitest run src/format.test.ts src/components/SparkCard.test.tsx` — Expected: PASS.

- [ ] **Step 5: Implement the map, layout, and Browse page**

`web/src/components/SparkMap.tsx`:
```tsx
import { Circle, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SparkSummary } from '../format';

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => map.setView([lat, lng], map.getZoom()), [lat, lng, map]);
  return null;
}

export function SparkMap({ center, sparks }: { center: { lat: number; lng: number }; sparks: SparkSummary[] }) {
  const navigate = useNavigate();
  return (
    <div className="map" data-testid="spark-map">
      <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: '100%' }}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Recenter lat={center.lat} lng={center.lng} />
        {sparks.map((s) => (
          <Circle
            key={s.id}
            center={[s.lat, s.lng]}
            radius={250}
            pathOptions={{ color: '#f59e0b', fillOpacity: 0.35 }}
            eventHandlers={{ click: () => navigate(`/sparks/${s.id}`) }}
          />
        ))}
      </MapContainer>
    </div>
  );
}
```

`web/src/components/Layout.tsx`:
```tsx
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

export function Layout({ children }: { children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('/notifications').then((r) => setUnread(r.unread)).catch(() => {});
  }, []);
  return (
    <>
      <main className="page">{children}</main>
      <nav className="tabbar" aria-label="Main">
        <Link to="/">Browse</Link>
        <Link to="/create">Create</Link>
        <Link to="/inbox">
          Inbox{unread > 0 && <span className="badge">{unread}</span>}
        </Link>
      </nav>
    </>
  );
}
```

`web/src/pages/Browse.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { api } from '../api';
import { SparkCard } from '../components/SparkCard';
import { SparkMap } from '../components/SparkMap';
import { CATEGORY_LABELS, NEIGHBOURHOODS, type SparkSummary } from '../format';

const DEFAULT_CENTER = NEIGHBOURHOODS[NEIGHBOURHOODS.length - 1];

export function Browse() {
  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [locationDenied, setLocationDenied] = useState(false);
  const [category, setCategory] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!('geolocation' in navigator)) return setLocationDenied(true);
    navigator.geolocation.getCurrentPosition(
      (p) => setCenter({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setLocationDenied(true),
      { timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: '8000' });
    if (category) q.set('category', category);
    api<SparkSummary[]>(`/sparks?${q}`)
      .then((r) => {
        setSparks(r);
        setError('');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [center, category]);

  return (
    <>
      <h1>Sparks near you</h1>
      {locationDenied && (
        <label>
          Location is off. Pick your area
          <select onChange={(e) => {
            const n = NEIGHBOURHOODS.find((x) => x.name === e.target.value);
            if (n) setCenter({ lat: n.lat, lng: n.lng });
          }}>
            {NEIGHBOURHOODS.map((n) => <option key={n.name}>{n.name}</option>)}
          </select>
        </label>
      )}
      <SparkMap center={center} sparks={sparks} />
      <div className="row" role="group" aria-label="Category">
        <button className={category === '' ? '' : 'secondary'} onClick={() => setCategory('')}>All</button>
        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
          <button key={k} className={category === k ? '' : 'secondary'} onClick={() => setCategory(k)}>{v}</button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && sparks.length === 0 && !error && <p className="muted">No Sparks nearby yet. Be the first to create one.</p>}
      {sparks.map((s) => <SparkCard key={s.id} spark={s} />)}
    </>
  );
}
```

`web/src/App.tsx` (replace the `/` route and add Layout):
```tsx
import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { Layout } from './components/Layout';
import { Browse } from './pages/Browse';
import { Login } from './pages/Login';

const protectedPage = (el: JSX.Element) => <RequireAuth><Layout>{el}</Layout></RequireAuth>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={protectedPage(<Browse />)} />
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
```

- [ ] **Step 6: Run tests and typecheck**

Run: `cd web && npx vitest run && npm run build` — Expected: PASS; build succeeds.

- [ ] **Step 7: Commit**

```bash
git add web
git commit -m "feat: browse Sparks on a map and list with category filters"
```

---

### Task 14: Create Spark and Spark detail screens

**Files:**
- Create: `web/src/pages/CreateSpark.tsx`, `web/src/pages/SparkDetail.tsx`
- Modify: `web/src/App.tsx`
- Test: `web/src/pages/CreateSpark.test.tsx`

**Interfaces:**
- Consumes: `api`, `ApiError`, `NEIGHBOURHOODS`, `CATEGORY_LABELS`, `formatStart`.
- Produces: `<CreateSpark />` (form → `POST /sparks` → navigate to `/sparks/:id`), `<SparkDetail />` (view, join/leave, host edit-in-place for venue/time, cancel, accept/decline/remove, report/block host).

- [ ] **Step 1: Write the failing test**

`web/src/pages/CreateSpark.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { CreateSpark } from './CreateSpark';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/create']}>
      <Routes>
        <Route path="/create" element={<CreateSpark />} />
        <Route path="/sparks/:id" element={<p>detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CreateSpark', () => {
  it('submits the form and navigates to the new Spark', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'new-id' }), { status: 201, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchFn);
    renderPage();

    await userEvent.type(screen.getByLabelText(/title/i), 'Morning yoga');
    await userEvent.selectOptions(screen.getByLabelText(/category/i), 'fitness');
    await userEvent.selectOptions(screen.getByLabelText(/area/i), 'Koramangala');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Sony World Signal park');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));

    await screen.findByText('detail page');
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body).toMatchObject({
      title: 'Morning yoga', category: 'fitness', areaLabel: 'Koramangala',
      venueText: 'Sony World Signal park', durationMin: 60, capacity: 6, joinMode: 'instant',
      lat: 12.9352, lng: 77.6245,
    });
    expect(new Date(body.startsAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('shows the server error and stays on the form', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 'host_limit', message: 'You can host up to 5 active Sparks' }), {
        status: 429, headers: { 'content-type': 'application/json' },
      }),
    ));
    renderPage();
    await userEvent.type(screen.getByLabelText(/title/i), 'Another one');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Somewhere');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));
    expect(await screen.findByText(/up to 5 active Sparks/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('detail page')).not.toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx vitest run src/pages/CreateSpark.test.tsx` — Expected: FAIL, module not found.

- [ ] **Step 3: Implement CreateSpark**

`web/src/pages/CreateSpark.tsx`:
```tsx
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CATEGORY_LABELS, NEIGHBOURHOODS } from '../format';

function defaultStart(): string {
  const d = new Date(Date.now() + 2 * 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateSpark() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('study');
  const [area, setArea] = useState(NEIGHBOURHOODS[0].name);
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState(defaultStart());
  const [durationMin, setDurationMin] = useState(60);
  const [capacity, setCapacity] = useState(6);
  const [joinMode, setJoinMode] = useState<'instant' | 'approval'>('instant');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const n = NEIGHBOURHOODS.find((x) => x.name === area)!;
      const { id } = await api<{ id: string }>('/sparks', {
        body: {
          title, description, category, areaLabel: n.name, venueText: venue,
          lat: n.lat, lng: n.lng, startsAt: new Date(startsAt).toISOString(),
          durationMin, capacity, joinMode,
        },
      });
      navigate(`/sparks/${id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the Spark');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h1>Create a Spark</h1>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
      <label>Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Area (shown on the map)
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          {NEIGHBOURHOODS.map((n) => <option key={n.name}>{n.name}</option>)}
        </select>
      </label>
      <label>Exact venue (shown only to people who join)
        <input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} required />
      </label>
      <label>Starts at<input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required /></label>
      <label>Duration
        <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))}>
          {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
      </label>
      <label>Max people (including you)
        <input type="number" min={2} max={20} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
      </label>
      <label>Joining
        <select value={joinMode} onChange={(e) => setJoinMode(e.target.value as 'instant' | 'approval')}>
          <option value="instant">Anyone can join instantly</option>
          <option value="approval">I approve each request</option>
        </select>
      </label>
      <label>Description (optional)
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>Create Spark</button>
    </form>
  );
}
```

- [ ] **Step 4: Run the CreateSpark test**

Run: `cd web && npx vitest run src/pages/CreateSpark.test.tsx` — Expected: PASS.

- [ ] **Step 5: Implement SparkDetail**

`web/src/pages/SparkDetail.tsx`:
```tsx
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CATEGORY_LABELS, formatStart } from '../format';

interface Detail {
  id: string; title: string; description: string; category: string; areaLabel: string;
  startsAt: string; endsAt: string; capacity: number; joinMode: 'instant' | 'approval';
  joinedCount: number; hostId: string; hostName: string | null; status: string;
  myStatus: string | null; venueText?: string; exactLat?: number; exactLng?: number;
  members?: { userId: string; displayName: string | null; status: string }[];
}

export function SparkDetail() {
  const { id } = useParams();
  const [s, setS] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [venue, setVenue] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api<Detail>(`/sparks/${id}`);
      setS(d);
      setVenue(d.venueText ?? '');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this Spark');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function act(path: string, method = 'POST', body: unknown = {}) {
    setError('');
    setNotice('');
    try {
      await api(`/sparks/${id}${path}`, { method, body });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }

  async function report(targetType: 'spark' | 'user', targetId: string) {
    const reason = window.prompt('What is wrong?');
    if (!reason) return;
    try {
      await api('/reports', { body: { targetType, targetId, reason } });
      setNotice('Thanks, we will review this.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the report');
    }
  }

  if (error && !s) return <p className="error" role="alert">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const isHost = s.myStatus === 'host';
  const open = s.status === 'active' && new Date(s.endsAt) > new Date();
  const full = s.joinedCount >= s.capacity;

  return (
    <>
      <span className="chip">{CATEGORY_LABELS[s.category]}</span>
      <h1>{s.title}</h1>
      <p className="muted">
        {formatStart(s.startsAt)} · {s.areaLabel} · hosted by {s.hostName ?? 'a neighbour'}
      </p>
      {s.status === 'cancelled' && <p className="error">This Spark was cancelled.</p>}
      {s.description && <p>{s.description}</p>}
      <p>{s.joinedCount}/{s.capacity} joined{full && ' · Full'}</p>

      {s.venueText ? (
        <div className="card" data-testid="venue">
          <strong>Venue</strong>
          <div>{s.venueText}</div>
          {s.exactLat !== undefined && (
            <a href={`https://www.openstreetmap.org/?mlat=${s.exactLat}&mlon=${s.exactLng}#map=17/${s.exactLat}/${s.exactLng}`} target="_blank" rel="noreferrer">
              Open on map
            </a>
          )}
        </div>
      ) : (
        <p className="muted">The exact venue is shared once you join.</p>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {open && !isHost && (
        <div className="row">
          {(s.myStatus === null || s.myStatus === 'left') && (
            <button onClick={() => act('/join')} disabled={full && s.joinMode === 'instant'}>
              {s.joinMode === 'approval' ? 'Request to join' : full ? 'Spark is full' : 'Join Spark'}
            </button>
          )}
          {s.myStatus === 'requested' && <span className="chip">Request sent</span>}
          {(s.myStatus === 'joined' || s.myStatus === 'requested') && (
            <button className="secondary" onClick={() => act('/leave')}>
              {s.myStatus === 'joined' ? 'Leave' : 'Withdraw request'}
            </button>
          )}
          {s.myStatus === 'declined' && <span className="muted">Your request was declined.</span>}
          {s.myStatus === 'removed' && <span className="muted">You were removed from this Spark.</span>}
        </div>
      )}

      {isHost && open && (
        <section>
          <h2>Manage</h2>
          {editing ? (
            <div>
              <label>Exact venue<input value={venue} onChange={(e) => setVenue(e.target.value)} /></label>
              <div className="row">
                <button onClick={async () => { await act('', 'PATCH', { venueText: venue }); setEditing(false); }}>Save</button>
                <button className="secondary" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="row">
              <button className="secondary" onClick={() => setEditing(true)}>Edit venue</button>
              <button className="danger" onClick={() => window.confirm('Cancel this Spark and notify everyone?') && act('/cancel')}>
                Cancel Spark
              </button>
            </div>
          )}
          <h3>People</h3>
          {s.members?.map((m) => (
            <div className="card" key={m.userId}>
              <div className="row">
                <strong>{m.displayName ?? 'Someone'}</strong>
                <span className="chip">{m.status}</span>
                {m.userId !== s.hostId && m.status === 'requested' && (
                  <>
                    <button onClick={() => act(`/requests/${m.userId}/accept`)}>Accept</button>
                    <button className="secondary" onClick={() => act(`/requests/${m.userId}/decline`)}>Decline</button>
                  </>
                )}
                {m.userId !== s.hostId && m.status === 'joined' && (
                  <button className="secondary" onClick={() => act(`/members/${m.userId}`, 'DELETE', undefined)}>Remove</button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {!isHost && (
        <div className="row" style={{ marginTop: 24 }}>
          <button className="secondary" onClick={() => report('spark', s.id)}>Report</button>
          <button className="secondary" onClick={async () => {
            if (!window.confirm('Block this host? You will no longer see their Sparks.')) return;
            await api('/blocks', { body: { userId: s.hostId } });
            setNotice('Host blocked.');
          }}>Block host</button>
        </div>
      )}
    </>
  );
}
```

Note: the `DELETE` call passes `body: undefined`, so `api` sends no body and method `DELETE` as given.

- [ ] **Step 6: Wire the routes**

In `web/src/App.tsx` add imports `CreateSpark` and `SparkDetail` and routes:
```tsx
      <Route path="/create" element={protectedPage(<CreateSpark />)} />
      <Route path="/sparks/:id" element={protectedPage(<SparkDetail />)} />
```

- [ ] **Step 7: Run tests and build**

Run: `cd web && npx vitest run && npm run build` — Expected: PASS; build succeeds.

- [ ] **Step 8: Commit**

```bash
git add web
git commit -m "feat: create Sparks and manage or join them from a detail page"
```

---

### Task 15: Inbox, push opt-in, admin review page

**Files:**
- Create: `web/src/push.ts`, `web/src/pages/Inbox.tsx`, `web/src/pages/AdminReports.tsx`
- Modify: `web/src/App.tsx`
- Test: `web/src/pages/Inbox.test.tsx`, `web/src/push.test.ts`

**Interfaces:**
- Produces:
  - `push.ts`: `pushSupported(): boolean`, `urlBase64ToUint8Array(b64: string): Uint8Array`, `enablePush(): Promise<'enabled' | 'denied' | 'unsupported'>`.
  - `<Inbox />` listing notifications (marks read on open) with an "Enable notifications" button; `<AdminReports />` at `/admin` for admins.

- [ ] **Step 1: Write the failing tests**

`web/src/push.test.ts`:
```ts
import { urlBase64ToUint8Array } from './push';

describe('urlBase64ToUint8Array', () => {
  it('decodes URL-safe base64 with missing padding', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array('_-8'))).toEqual([255, 239]);
  });
});
```

`web/src/pages/Inbox.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Inbox } from './Inbox';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('Inbox', () => {
  it('lists notifications with links and marks them read', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({
        unread: 1,
        items: [
          { id: 'n1', type: 'request_accepted', title: 'You are in! Your request was accepted', sparkId: 's1', read: false, createdAt: new Date().toISOString() },
          { id: 'n2', type: 'spark_cancelled', title: 'A Spark you joined was cancelled', sparkId: 's2', read: true, createdAt: new Date().toISOString() },
        ],
      }))
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal('fetch', fetchFn);

    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/your request was accepted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /your request was accepted/i })).toHaveAttribute('href', '/sparks/s1');
    expect(fetchFn.mock.calls[1][0]).toBe('/api/notifications/read');
  });

  it('shows an empty state', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json({ unread: 0, items: [] }))
      .mockResolvedValueOnce(json({ ok: true })));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd web && npx vitest run src/push.test.ts src/pages/Inbox.test.tsx` — Expected: FAIL, modules not found.

- [ ] **Step 3: Implement push helpers**

`web/src/push.ts`:
```ts
import { api } from './api';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function urlBase64ToUint8Array(b64: string): Uint8Array {
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush(): Promise<'enabled' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const { key } = await api<{ key: string }>('/push/public-key');
  if (!key) return 'unsupported';
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
  const json = sub.toJSON();
  await api('/push/subscribe', { body: { endpoint: json.endpoint, keys: json.keys } });
  return 'enabled';
}
```

- [ ] **Step 4: Implement Inbox and AdminReports**

`web/src/pages/Inbox.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { enablePush, pushSupported } from '../push';

interface Item { id: string; type: string; title: string; sparkId: string | null; read: boolean; createdAt: string }

export function Inbox() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [pushState, setPushState] = useState('');

  useEffect(() => {
    api<{ items: Item[] }>('/notifications')
      .then((r) => {
        setItems(r.items);
        return api('/notifications/read', { body: {} });
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <h1>Inbox</h1>
      {pushSupported() && pushState !== 'enabled' && (
        <p>
          <button className="secondary" onClick={async () => setPushState(await enablePush())}>Enable notifications</button>
          {pushState === 'denied' && <span className="muted"> Notifications are blocked in your browser settings.</span>}
          {pushState === 'unsupported' && <span className="muted"> Install Spark to your home screen to enable notifications.</span>}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {items && items.length === 0 && <p className="muted">No notifications yet.</p>}
      {items?.map((n) => {
        const body = (
          <>
            <strong>{n.title}</strong>
            <div className="muted">{new Date(n.createdAt).toLocaleString('en-IN')}</div>
          </>
        );
        return n.sparkId ? (
          <Link key={n.id} className="card" to={`/sparks/${n.sparkId}`} aria-label={n.title}>{body}</Link>
        ) : (
          <div key={n.id} className="card">{body}</div>
        );
      })}
    </>
  );
}
```

`web/src/pages/AdminReports.tsx`:
```tsx
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface Report { id: string; targetType: string; targetId: string; reason: string; reporterName: string | null; createdAt: string }

export function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<Report[]>('/admin/reports').then(setReports).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function resolve(id: string, status: 'reviewed' | 'dismissed') {
    await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status } });
    load();
  }

  return (
    <>
      <h1>Open reports</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {reports.length === 0 && !error && <p className="muted">Nothing to review.</p>}
      {reports.map((r) => (
        <div className="card" key={r.id}>
          <strong>{r.targetType}: {r.targetId}</strong>
          <div>{r.reason}</div>
          <div className="muted">Reported by {r.reporterName ?? 'unknown'}</div>
          <div className="row">
            <button onClick={() => resolve(r.id, 'reviewed')}>Mark reviewed</button>
            <button className="secondary" onClick={() => resolve(r.id, 'dismissed')}>Dismiss</button>
          </div>
        </div>
      ))}
    </>
  );
}
```

- [ ] **Step 5: Wire the routes**

In `web/src/App.tsx` add imports for `Inbox` and `AdminReports` and routes:
```tsx
      <Route path="/inbox" element={protectedPage(<Inbox />)} />
      <Route path="/admin" element={protectedPage(<AdminReports />)} />
```

- [ ] **Step 6: Run tests and build**

Run: `cd web && npx vitest run && npm run build` — Expected: PASS; build succeeds.

- [ ] **Step 7: Commit**

```bash
git add web
git commit -m "feat: inbox, web push opt-in, and admin report review"
```

---

### Task 16: End-to-end happy path and local run instructions

**Files:**
- Create: `web/playwright.config.ts`, `web/e2e/happy-path.spec.ts`, `README.md`

**Interfaces:**
- Consumes: the running server (`SMS_DRIVER=console`, dev OTP endpoint `GET /api/dev/otp/:phone`) and the Vite dev server.

- [ ] **Step 1: Write the Playwright config and the failing e2e test**

`web/playwright.config.ts`:
```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  use: { baseURL: 'http://localhost:5173', ...devices['Pixel 7'] },
  webServer: [
    {
      command: 'cd ../server && npm run migrate && npm run start',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: true,
      env: { SMS_DRIVER: 'console', DATABASE_URL: 'postgres://spark:spark@localhost:5433/spark', REDIS_URL: 'redis://localhost:6380/2' },
    },
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
  ],
});
```

`web/e2e/happy-path.spec.ts`:
```ts
import { expect, test, type Browser } from '@playwright/test';

async function signIn(browser: Browser, digits: string, name: string) {
  const ctx = await browser.newContext({
    baseURL: 'http://localhost:5173',
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(digits);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  const { code } = await (await page.request.get(`/api/dev/otp/${encodeURIComponent('+91' + digits)}`)).json();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  return page;
}

test('host creates a Spark, another user finds it, joins, and sees the venue', async ({ browser }) => {
  const suffix = String(Date.now()).slice(-6);
  const hostPage = await signIn(browser, `98${suffix}01`, 'Host');
  const guestPage = await signIn(browser, `98${suffix}02`, 'Guest');

  const title = `E2E study jam ${suffix}`;
  await hostPage.getByRole('link', { name: 'Create' }).click();
  await hostPage.getByLabel('Title').fill(title);
  await hostPage.getByLabel('Exact venue').fill('Table by the window, Blue Tokai');
  await hostPage.getByRole('button', { name: 'Create Spark' }).click();
  await expect(hostPage.getByRole('heading', { name: title })).toBeVisible();

  await guestPage.reload();
  await expect(guestPage.getByText(title)).toBeVisible();
  await guestPage.getByText(title).click();
  await expect(guestPage.getByText(/exact venue is shared once you join/i)).toBeVisible();
  await expect(guestPage.getByText('Blue Tokai')).toHaveCount(0);

  await guestPage.getByRole('button', { name: 'Join Spark' }).click();
  await expect(guestPage.getByTestId('venue')).toContainText('Blue Tokai');

  await hostPage.reload();
  await expect(hostPage.getByText('2/6 joined')).toBeVisible();
  await hostPage.getByRole('link', { name: 'Inbox' }).click();
  await expect(hostPage.getByText('Someone joined your Spark')).toBeVisible();
});
```

- [ ] **Step 2: Install browsers and run to see it execute**

Run: `cd web && npx playwright install chromium && npm run e2e`
Expected: PASS. (If Docker containers are not running, start them with `docker compose up -d` from the repo root first. Phone numbers are 10 digits starting with 98 and the rest derived from the timestamp, so reruns do not collide on rate limits.)

If the test fails, fix the underlying defect in the earlier task whose behavior is wrong, re-run that task's unit tests, then re-run the e2e. Do not weaken the e2e assertions.

- [ ] **Step 3: Write the README**

`README.md`:
```markdown
# Spark

Scheduled, location-anchored micro-meetups for Bengaluru. PWA + Fastify + Postgres/PostGIS.

## Run locally

```bash
docker compose up -d
cd server && npm install && npm run migrate && npm run start   # API on :3000
cd web && npm install && npm run dev                            # PWA on :5173
```

OTP codes print to the server console when `SMS_DRIVER=console` (default).

## Tests

```bash
cd server && npm test        # needs docker compose up
cd web && npm test           # unit tests
cd web && npm run e2e        # Playwright happy path
```

## Environment (server)

| Variable | Purpose |
|---|---|
| DATABASE_URL, REDIS_URL | Postgres and Redis |
| JWT_SECRET | Session signing (set a long random value in production) |
| ADMIN_PHONES | Comma-separated E.164 numbers allowed to use `/admin` |
| SMS_DRIVER | `console` (dev) or `msg91` |
| MSG91_AUTH_KEY, MSG91_TEMPLATE_ID | MSG91 OTP (requires DLT-registered sender and template) |
| VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT | Web push (`npx web-push generate-vapid-keys`) |

## Before launch

- Complete DLT registration for the SMS sender ID and OTP template.
- Verify the MSG91 request shape against their sandbox before switching `SMS_DRIVER=msg91`.
- Set `NODE_ENV=production` so cookies are `Secure` and the dev OTP endpoint is disabled.
- Replace the placeholder PWA icons.
```

- [ ] **Step 4: Run every suite one last time**

Run: `cd server && npx vitest run && npm run typecheck && cd ../web && npx vitest run && npm run build`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
cd /Users/saurav/Projects/spark
git add -A
git commit -m "test: end-to-end happy path; docs: README and launch checklist"
```

---

## Self-Review

**Spec coverage**

| Spec requirement | Task |
|---|---|
| PWA, installable, push-capable SW | 11, 15 |
| Bengaluru only | 6 (bounds), 13 (neighbourhoods) |
| Phone OTP, limits, session cookie | 4 |
| Scheduled Sparks, start ≤ 7 days, 30–90 min | 6 |
| Capacity 2–20 default 6; host auto-joined | 6 |
| Host limit of 5 active Sparks | 6 |
| Join modes, grace window, capacity under concurrency | 8 |
| Removed/declined cannot rejoin | 8 |
| Fuzzed point ≤ 500 m, regenerated on location edit | 2, 6 |
| Exact venue only to host/joined; fields absent for others | 7 |
| Browse sorted by start then distance; map + list; category filter | 7, 13 |
| Fixed categories | 6, 13 |
| Notifications: inbox always, push best-effort, 410 cleanup | 5 |
| Edit anytime with notifications; cancel notifies joined and requested | 6 |
| Capacity cannot drop below joined | 6 |
| Report, block, admin queue, hard-coded admins | 9, 15 |
| Blocks hide Sparks both ways | 7, 8 |
| 30-day retention purge | 10 |
| Error handling table (409, 410, 422, SMS failure, push failure, location denied) | 4, 5, 6, 8, 13 |
| Testing strategy (unit, integration on real PostGIS, e2e) | all tasks |
| DLT and iPhone push notes | 16 (README), 15 (UI hint) |

**Items the spec states that the plan intentionally clarifies** (add these lines to the spec when approving the plan): declined requesters cannot re-request; Spark coordinates must lie inside the Bengaluru box; all routes live under `/api`.

**Placeholder scan:** none; every code step contains full code. The MSG91 request shape is implemented from documented parameters and flagged for sandbox verification in the README, because it can only be confirmed against a live account.

**Type consistency:** `Deps`, `AppError`, `withNotifications`, `NotificationType` values, join statuses, `SparkSummary` fields, and route paths are used identically across tasks. `getSpark`'s `distanceM` is not meaningful (documented in Task 7) and is never displayed by the client.
