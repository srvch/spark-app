import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { distanceMeters } from '../src/lib/fuzz';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const LAT = 12.97163;
const LNG = 77.59467;
const VENUE = 'Unmistakable Venue Text 42';
const near = '?lat=12.9716&lng=77.5946&radiusM=5000';

async function createAsHost() {
  const host = await t.login('+919876543210', 'Host');
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/sparks',
    headers: { cookie: host.cookie },
    payload: {
      title: 'Privacy check',
      category: 'study',
      lat: LAT,
      lng: LNG,
      areaLabel: 'Indiranagar',
      venueText: VENUE,
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      durationMin: 60,
      capacity: 6,
      joinMode: 'approval',
    },
  });
  expect(res.statusCode).toBe(201);
  return { host, id: res.json().id as string };
}

function assertNoLeak(body: string) {
  for (const needle of [VENUE, 'venueText', 'exactLat', 'exactLng', String(LAT), String(LNG)]) {
    expect(body).not.toContain(needle);
  }
}

describe('coordinate privacy through the real create route', () => {
  it.each(['non-member', 'requested'])('hides exact location from a %s', async (kind) => {
    const { id } = await createAsHost();
    const v = await t.login('+919876543211', 'Viewer');
    if (kind === 'requested') {
      await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'requested')`, [id, v.userId]);
    }
    const list = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    const detail = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: v.cookie } });
    expect(list.statusCode).toBe(200);
    expect(detail.statusCode).toBe(200);
    assertNoLeak(list.body);
    assertNoLeak(detail.body);

    const item = list.json().find((s: { id: string }) => s.id === id);
    for (const s of [item, detail.json()]) {
      expect(s.lat).not.toBe(LAT);
      expect(s.lng).not.toBe(LNG);
      expect(distanceMeters({ lat: LAT, lng: LNG }, { lat: s.lat, lng: s.lng })).toBeLessThanOrEqual(500);
    }
  });

  it('reveals venue and exact coordinates to a joined member', async () => {
    const { id } = await createAsHost();
    const m = await t.login('+919876543211', 'Member');
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [id, m.userId]);
    const res = await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: m.cookie } });
    const d = res.json();
    expect(d.venueText).toBe(VENUE);
    expect(d.exactLat).toBeCloseTo(LAT, 6);
    expect(d.exactLng).toBeCloseTo(LNG, 6);
  });
});

describe('symmetric blocks', () => {
  it.each([
    ['host blocks viewer', true],
    ['viewer blocks host', false],
  ])('%s: browse, detail and join all hide the Spark', async (_label, hostBlocks) => {
    const { host, id } = await createAsHost();
    const v = await t.login('+919876543211', 'Viewer');
    const [blocker, blocked] = hostBlocks ? [host.userId, v.userId] : [v.userId, host.userId];
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker, blocked]);

    const list = await t.app.inject({ method: 'GET', url: `/api/sparks${near}`, headers: { cookie: v.cookie } });
    expect(list.json()).toHaveLength(0);
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}`, headers: { cookie: v.cookie } })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie: v.cookie } })).statusCode).toBe(404);
  });
  // accept in both directions is covered in joins.test.ts ("refuses accept when ... blocked ...").
});
