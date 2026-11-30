import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const call = (method: string, cookie: string, url: string) => t.app.inject({ method: method as 'GET', url: `/api${url}`, headers: { cookie }, payload: {} });
const joinAs = (sparkId: string, userId: string) =>
  t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [sparkId, userId]);

describe('On my way', () => {
  it('lets a member say they are on their way only close to the start, and shows the count', async () => {
    const host = await t.login('+919800000141', 'Host');
    const member = await t.login('+919800000142', 'Member');
    const soon = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 60 * 60_000) });
    const later = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 6 * 3_600_000) });
    await joinAs(soon, member.userId);
    await joinAs(later, member.userId);

    expect((await call('POST', member.cookie, `/sparks/${later}/on-my-way`)).statusCode).toBe(422);
    expect((await call('POST', member.cookie, `/sparks/${soon}/on-my-way`)).statusCode).toBe(200);
    const extras = (await call('GET', member.cookie, `/sparks/${soon}/extras`)).json();
    expect(extras).toMatchObject({ onMyWay: true, onMyWayCount: 1 });
    expect((await call('DELETE', member.cookie, `/sparks/${soon}/on-my-way`)).statusCode).toBe(200);
    expect((await call('GET', member.cookie, `/sparks/${soon}/extras`)).json().onMyWay).toBe(false);
  });
});

describe('Saved Sparks', () => {
  it('saves a Spark, lists it, and removes it', async () => {
    const host = await t.login('+919800000143', 'Host');
    const viewer = await t.login('+919800000144', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * 3_600_000) });
    expect((await call('POST', viewer.cookie, `/sparks/${id}/save`)).statusCode).toBe(200);
    expect((await call('GET', viewer.cookie, `/sparks/${id}/extras`)).json().saved).toBe(true);
    const list = (await call('GET', viewer.cookie, '/me/saved')).json();
    expect(list.items.map((i: { id: string }) => i.id)).toEqual([id]);
    await call('DELETE', viewer.cookie, `/sparks/${id}/save`);
    expect((await call('GET', viewer.cookie, '/me/saved')).json().items).toHaveLength(0);
  });
});

describe('Repeat Sparks', () => {
  it('refuses a subscription to a Spark that does not repeat', async () => {
    const host = await t.login('+919800000145', 'Host');
    const viewer = await t.login('+919800000146', 'Viewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * 3_600_000) });
    expect((await call('POST', viewer.cookie, `/sparks/${id}/series/subscribe`)).json().code).toBe('not_repeating');
  });

  it('subscribers hear when the series is on again, once each', async () => {
    const host = await t.login('+919800000147', 'Host');
    const fan = await t.login('+919800000148', 'Fan');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * 3_600_000) });
    const series = await t.deps.db.query(
      `INSERT INTO spark_series (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text, next_starts_at, duration_min, capacity, join_mode, skill, audience, remaining, status)
       VALUES ($1, 'Weekly', '', 'fitness', ST_SetSRID(ST_MakePoint(77.6, 12.97), 4326)::geography, ST_SetSRID(ST_MakePoint(77.6, 12.97), 4326)::geography, 'Indiranagar', 'Park', now() - interval '1 minute', 60, 6, 'instant', 'any', 'everyone', NULL, 'active')
       RETURNING id`,
      [host.userId],
    );
    const seriesId = series.rows[0].id;
    await t.deps.db.query('UPDATE sparks SET series_id = $2 WHERE id = $1', [id, seriesId]);
    expect((await call('POST', fan.cookie, `/sparks/${id}/series/subscribe`)).statusCode).toBe(200);
    expect((await call('GET', fan.cookie, `/sparks/${id}/extras`)).json()).toMatchObject({ isSeries: true, seriesSubscribed: true });

    const { generateDueOccurrences } = await import('../src/modules/sparks/series');
    await generateDueOccurrences(t.deps);
    const n = (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'series_next'", [fan.userId])).rows[0].n;
    expect(n).toBe(1);
  });
});

describe('Calendar feed', () => {
  it('gives a private calendar link that lists the Sparks you are in, with cancelled ones marked', async () => {
    const host = await t.login('+919800000149', 'Host');
    const member = await t.login('+919800000150', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board, games; night', startsAt: new Date(Date.now() + 5 * 3_600_000) });
    await joinAs(id, member.userId);
    const link = (await call('POST', member.cookie, '/me/calendar-link')).json().url as string;
    expect(link).toMatch(/\/api\/calendar\/[0-9a-f]{48}\.ics$/);
    const file = link.slice(link.indexOf('/api/calendar/') + '/api/calendar/'.length);
    const res = await t.app.inject({ method: 'GET', url: `/api/calendar/${file}` });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(`UID:${id}@spark`);
    expect(res.body).toContain('SUMMARY:Board\\, games\; night');
    expect(res.body).not.toContain('STATUS:CANCELLED');
    expect((await t.app.inject({ method: 'GET', url: '/api/calendar/nope.ics' })).statusCode).toBe(404);
  });
});
