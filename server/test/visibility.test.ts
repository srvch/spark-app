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

describe('invalid ids', () => {
  it('returns 400 invalid_input for a non-UUID Spark id', async () => {
    const v = await t.login('+919876543211', 'Viewer');
    const res = await t.app.inject({ method: 'GET', url: '/api/sparks/not-a-uuid', headers: { cookie: v.cookie } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ code: 'invalid_input', message: 'Invalid id' });
  });
});
