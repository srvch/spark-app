import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generateDueOccurrences } from '../src/modules/sparks/series';
import { buildTestApp, type TestCtx, makePro } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const DAY = 86_400_000;
const req = (method: 'GET' | 'POST', cookie: string, url: string, payload?: unknown) =>
  t.app.inject({ method, url: `/api${url}`, headers: { cookie }, ...(payload ? { payload: payload as object } : {}) });
const body = (startsAt: Date, over: Record<string, unknown> = {}) => ({
  title: 'Weekly badminton', category: 'fitness', lat: 12.9716, lng: 77.5946, areaLabel: 'Indiranagar', venueText: 'Court 3',
  startsAt: startsAt.toISOString(), durationMin: 60, capacity: 6, joinMode: 'instant', ...over,
});
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
const sparksOf = async (hostId: string) => (await t.deps.db.query('SELECT * FROM sparks WHERE host_id = $1 ORDER BY starts_at', [hostId])).rows;

describe('creating a weekly Spark', () => {
  it('makes the first occurrence now and a series that points one week on', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    const start = inHours(5);
    const res = await req('POST', host.cookie, '/sparks', body(start, { repeat: { every: 'week', times: 4 } }));
    expect(res.statusCode).toBe(201);
    const [first] = await sparksOf(host.userId);
    expect(first.series_id).not.toBeNull();
    const s = (await t.deps.db.query('SELECT * FROM spark_series WHERE id = $1', [first.series_id])).rows[0];
    expect(new Date(s.next_starts_at).getTime()).toBe(start.getTime() + 7 * DAY);
    expect(s.remaining).toBe(3);
    expect(s.status).toBe('active');
  });

  it('"until I stop" has no end, and a normal Spark has no series', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    await req('POST', host.cookie, '/sparks', body(inHours(5), { repeat: { every: 'week' } }));
    await req('POST', host.cookie, '/sparks', body(inHours(6), { title: 'One off' }));
    const rows = await sparksOf(host.userId);
    expect(rows.find((r) => r.title === 'One off').series_id).toBeNull();
    expect((await t.deps.db.query('SELECT remaining FROM spark_series')).rows[0].remaining).toBeNull();
  });

  it('rejects other repeat values and more than 3 active series', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    expect((await req('POST', host.cookie, '/sparks', body(inHours(5), { repeat: { every: 'day' } }))).statusCode).toBe(400);
    expect((await req('POST', host.cookie, '/sparks', body(inHours(5), { repeat: { every: 'week', times: 5 } }))).statusCode).toBe(400);
    for (let i = 0; i < 3; i++) {
      expect((await req('POST', host.cookie, '/sparks', body(inHours(5 + i), { title: `Series ${i}`, repeat: { every: 'week' } }))).statusCode).toBe(201);
    }
    const res = await req('POST', host.cookie, '/sparks', body(inHours(9), { title: 'Series 4', repeat: { every: 'week' } }));
    expect(res.statusCode).toBe(429);
    expect(res.json().code).toBe('series_limit');
  });
});

describe('the job that creates later occurrences', () => {
  async function weekly(times?: number) {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    const start = inHours(5);
    await req('POST', host.cookie, '/sparks', body(start, { repeat: { every: 'week', ...(times ? { times } : {}) } }));
    return { host, start };
  }

  it('does nothing until the next one is within 7 days', async () => {
    const { host } = await weekly();
    expect(await generateDueOccurrences(t.deps)).toBe(0); // next is 7 days + 5h away
    expect(await sparksOf(host.userId)).toHaveLength(1);
  });

  it('creates the next occurrence one week after the last, with the same details, once', async () => {
    const { host, start } = await weekly();
    // The next one is 7 days + 5h away, so it only comes inside the 7 day window a few hours later.
    const later = new Date(Date.now() + 6 * 3_600_000);
    expect(await generateDueOccurrences(t.deps, later)).toBe(1);
    expect(await generateDueOccurrences(t.deps, later)).toBe(0); // idempotent
    const rows = await sparksOf(host.userId);
    expect(rows).toHaveLength(2);
    expect(new Date(rows[1].starts_at).getTime()).toBe(start.getTime() + 7 * DAY);
    expect(rows[1]).toMatchObject({ title: 'Weekly badminton', venue_text: 'Court 3', capacity: 6, series_id: rows[0].series_id, status: 'active' });
    const joined = await t.deps.db.query(`SELECT 1 FROM joins WHERE spark_id = $1 AND user_id = $2 AND status = 'joined'`, [rows[1].id, host.userId]);
    expect(joined.rowCount).toBe(1);
  });

  it('tells people who joined the last one, not the host or people who left', async () => {
    const { host } = await weekly();
    const regular = await t.login('+919876543212', 'Regular');
    const left = await t.login('+919876543213', 'Left');
    const first = (await sparksOf(host.userId))[0];
    await req('POST', regular.cookie, `/sparks/${first.id}/join`, {});
    await req('POST', left.cookie, `/sparks/${first.id}/join`, {});
    await req('POST', left.cookie, `/sparks/${first.id}/leave`, {});
    await generateDueOccurrences(t.deps, new Date(Date.now() + 6 * 3_600_000));
    const next = (await sparksOf(host.userId))[1];
    const note = (uid: string) => t.deps.db.query(`SELECT spark_id FROM notifications WHERE user_id = $1 AND type = 'series_next'`, [uid]);
    expect((await note(regular.userId)).rows).toEqual([{ spark_id: next.id }]);
    expect((await note(left.userId)).rowCount).toBe(0);
    expect((await note(host.userId)).rowCount).toBe(0);
  });

  it('stops after the chosen number of times', async () => {
    const { host } = await weekly(4);
    for (let w = 1; w <= 6; w++) await generateDueOccurrences(t.deps, new Date(Date.now() + w * 7 * DAY));
    expect(await sparksOf(host.userId)).toHaveLength(4);
    expect((await t.deps.db.query('SELECT status FROM spark_series')).rows[0].status).toBe('ended');
  });

  it('does not pile up occurrences after downtime: past weeks are skipped, not created', async () => {
    const { host } = await weekly();
    await generateDueOccurrences(t.deps, new Date(Date.now() + 30 * DAY));
    const rows = await sparksOf(host.userId);
    expect(rows.length).toBeLessThanOrEqual(2);
    for (const r of rows.slice(1)) expect(new Date(r.starts_at).getTime()).toBeGreaterThan(Date.now() + 30 * DAY);
  });

  it('ends the series when the host is suspended', async () => {
    const { host } = await weekly();
    await t.deps.db.query('UPDATE users SET suspended_at = now() WHERE id = $1', [host.userId]);
    expect(await generateDueOccurrences(t.deps, new Date(Date.now() + 6 * 3_600_000))).toBe(0);
    expect((await t.deps.db.query('SELECT status FROM spark_series')).rows[0].status).toBe('ended');
  });
});

describe('ending a series', () => {
  it('only the host can; it cancels upcoming occurrences, tells members, and stops the job', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    const member = await t.login('+919876543212', 'Member');
    await req('POST', host.cookie, '/sparks', body(inHours(5), { repeat: { every: 'week' } }));
    const first = (await sparksOf(host.userId))[0];
    await req('POST', member.cookie, `/sparks/${first.id}/join`, {});

    expect((await req('POST', member.cookie, `/sparks/${first.id}/end-series`, {})).statusCode).toBe(403);
    expect((await req('POST', host.cookie, `/sparks/${first.id}/end-series`, {})).statusCode).toBe(200);
    expect((await sparksOf(host.userId))[0].status).toBe('cancelled');
    expect((await t.deps.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'spark_cancelled'`, [member.userId])).rowCount).toBe(1);
    expect(await generateDueOccurrences(t.deps, new Date(Date.now() + 6 * 3_600_000))).toBe(0);
  });

  it('is a 422 for a Spark that is not part of a series', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    await req('POST', host.cookie, '/sparks', body(inHours(5)));
    const id = (await sparksOf(host.userId))[0].id;
    expect((await req('POST', host.cookie, `/sparks/${id}/end-series`, {})).statusCode).toBe(422);
  });

  it('shows on the Spark detail whether it repeats', async () => {
    const host = await t.login('+919876543211', 'Host');
    await makePro(t.deps.db, host.userId);
    await req('POST', host.cookie, '/sparks', body(inHours(5), { repeat: { every: 'week' } }));
    const id = (await sparksOf(host.userId))[0].id;
    expect((await req('GET', host.cookie, `/sparks/${id}`)).json()).toMatchObject({ recurring: true, seriesActive: true });
    await req('POST', host.cookie, `/sparks/${id}/end-series`, {});
    expect((await req('GET', host.cookie, `/sparks/${id}`)).json()).toMatchObject({ recurring: true, seriesActive: false });
  });
});
