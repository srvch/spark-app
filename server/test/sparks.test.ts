import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, makePro, type TestCtx } from './helpers';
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
              EXTRACT(EPOCH FROM (ends_at - starts_at)) / 60 AS len_min FROM sparks WHERE id = $1`,
      [id],
    );
    const r = rows[0];
    expect(distanceMeters({ lat: r.elat, lng: r.elng }, { lat: r.flat, lng: r.flng })).toBeLessThanOrEqual(500.5);
    expect(Number(r.len_min)).toBe(60);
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
    ['duration 250', { durationMin: 250 }],
    ['capacity 1', { capacity: 1 }],
    ['capacity 31', { capacity: 31 }],
    ['bad category', { category: 'karaoke' }],
    ['latitude off the globe', { lat: 91, lng: 77.2 }],
    ['longitude off the globe', { lat: 28.6, lng: 181 }],
    ['empty title', { title: '' }],
  ])('rejects invalid input: %s', async (_n, over) => {
    const a = await t.login('+919876543210', 'Asha');
    const res = await create(a.cookie, over);
    expect(res.statusCode).toBe(400);
  });

  it.each([
    ['Delhi', 28.6139, 77.209],
    ['New York', 40.7128, -74.006],
    ['Sydney', -33.8688, 151.2093],
  ])('accepts a Spark in %s and finds it nearby there', async (_n, lat, lng) => {
    const a = await t.login('+919876543210', 'Asha');
    const res = await create(a.cookie, { lat, lng });
    expect(res.statusCode).toBe(201);
    // Your own Sparks are not in the nearby list, so a neighbour looks for it.
    const neighbour = await t.login('+919800000999', 'Neighbour');
    const near = await t.app.inject({ method: 'GET', url: `/api/sparks?lat=${lat}&lng=${lng}&radiusM=2000`, headers: { cookie: neighbour.cookie } });
    expect(near.json().map((s: { id: string }) => s.id)).toEqual([res.json().id]);
  });

  it('defaults capacity to 6', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const payload = body();
    delete (payload as Record<string, unknown>).capacity;
    const res = await t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie: a.cookie }, payload });
    const { rows } = await t.deps.db.query('SELECT capacity FROM sparks WHERE id = $1', [res.json().id]);
    expect(rows[0].capacity).toBe(6);
  });

  it('limits a free host to 2 active Sparks, and a Pro host to 10', async () => {
    const a = await t.login('+919876543210', 'Asha');
    for (let i = 0; i < 2; i++) expect((await create(a.cookie)).statusCode).toBe(201);
    const third = await create(a.cookie);
    expect(third.statusCode).toBe(429);
    expect(third.json().code).toBe('host_limit');
    const pro = await t.login('+919876543211', 'Pro Host');
    await makePro(t.deps.db, pro.userId);
    for (let i = 0; i < 10; i++) expect((await create(pro.cookie)).statusCode).toBe(201);
    expect((await create(pro.cookie)).json().code).toBe('host_limit');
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
