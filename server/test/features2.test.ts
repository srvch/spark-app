import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isQuietHour } from '../src/lib/quietHours';
import { completeProfile, buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const req = (method: 'GET' | 'POST' | 'PATCH', cookie: string, url: string, payload?: unknown) =>
  t.app.inject({ method, url: `/api${url}`, headers: { cookie }, ...(payload ? { payload: payload as object } : {}) });
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
const body = (startsAt: Date, over: Record<string, unknown> = {}) => ({
  title: 'Study jam', category: 'study', lat: 12.9716, lng: 77.5946, areaLabel: 'Indiranagar', venueText: 'Table 4',
  startsAt: startsAt.toISOString(), durationMin: 60, capacity: 6, joinMode: 'instant', ...over,
});
async function guest(): Promise<{ cookie: string; userId: string }> {
  const res = await t.app.inject({ method: 'POST', url: '/api/auth/guest' });
  const cookie = String(res.headers['set-cookie']).split(';')[0];
  await completeProfile(t.deps.db, res.json().userId);
  return { cookie, userId: res.json().userId };
}

describe('skill level and verified-only Sparks', () => {
  it('stores the skill level and audience when a Spark is created, and shows them', async () => {
    const host = await t.login('+919876543211', 'Host');
    const res = await req('POST', host.cookie, '/sparks', body(inHours(5), { skill: 'beginner', audience: 'verified' }));
    expect(res.statusCode).toBe(201);
    const detail = (await req('GET', host.cookie, `/sparks/${res.json().id}`)).json();
    expect(detail).toMatchObject({ skill: 'beginner', audience: 'verified' });
  });

  it('defaults to any level and everyone, and rejects unknown values', async () => {
    const host = await t.login('+919876543211', 'Host');
    const res = await req('POST', host.cookie, '/sparks', body(inHours(5)));
    expect((await req('GET', host.cookie, `/sparks/${res.json().id}`)).json()).toMatchObject({ skill: 'any', audience: 'everyone' });
    expect((await req('POST', host.cookie, '/sparks', body(inHours(6), { skill: 'expert' }))).statusCode).toBe(400);
    expect((await req('POST', host.cookie, '/sparks', body(inHours(6), { audience: 'women' }))).statusCode).toBe(400);
  });

  it('a verified-only Spark turns guests away, but lets verified members in', async () => {
    const host = await t.login('+919876543211', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, capacity: 6 });
    await t.deps.db.query(`UPDATE sparks SET audience = 'verified' WHERE id = $1`, [id]);
    const g = await guest();
    const refused = await req('POST', g.cookie, `/sparks/${id}/join`);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('verified_only');
    const verified = await t.login('+919876543212', 'Verified');
    expect((await req('POST', verified.cookie, `/sparks/${id}/join`)).statusCode).toBe(200);
  });
});

describe('attendance check-in', () => {
  async function started(hoursFromNow: number, status: 'active' | 'cancelled' = 'active') {
    const host = await t.login('+919876543211', 'Host');
    const member = await t.login('+919876543212', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + hoursFromNow * 3_600_000), status });
    await req('POST', member.cookie, `/sparks/${id}/join`);
    return { host, member, id };
  }

  it('a member can check in from 30 minutes before start until the end', async () => {
    const { member, id } = await started(0.2); // starts in 12 minutes
    const res = await req('POST', member.cookie, `/sparks/${id}/checkin`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ checkedIn: true });
    expect((await req('GET', member.cookie, `/sparks/${id}`)).json().myCheckedIn).toBe(true);
    // checking in twice keeps the first time
    const first = (await t.deps.db.query('SELECT checked_in_at FROM joins WHERE spark_id = $1 AND user_id = $2', [id, member.userId])).rows[0].checked_in_at;
    await req('POST', member.cookie, `/sparks/${id}/checkin`);
    const again = (await t.deps.db.query('SELECT checked_in_at FROM joins WHERE spark_id = $1 AND user_id = $2', [id, member.userId])).rows[0].checked_in_at;
    expect(new Date(again).getTime()).toBe(new Date(first).getTime());
  });

  it('refuses check-in too early, and for a cancelled Spark', async () => {
    const early = await started(3);
    expect((await req('POST', early.member.cookie, `/sparks/${early.id}/checkin`)).statusCode).toBe(422);
    const cancelled = await started(0.1, 'cancelled');
    expect((await req('POST', cancelled.member.cookie, `/sparks/${cancelled.id}/checkin`)).statusCode).toBe(410);
  });

  it('refuses people who are not in the Spark', async () => {
    const { id } = await started(0.2);
    const outsider = await t.login('+919876543213', 'Outsider');
    expect((await req('POST', outsider.cookie, `/sparks/${id}/checkin`)).statusCode).toBe(403);
  });

  it('the host sees how many have checked in', async () => {
    const { host, member, id } = await started(0.2);
    await req('POST', member.cookie, `/sparks/${id}/checkin`);
    await req('POST', host.cookie, `/sparks/${id}/checkin`);
    expect((await req('GET', host.cookie, `/sparks/${id}`)).json().checkedInCount).toBe(2);
  });
});

describe('host dashboard data', () => {
  it('lists each upcoming Spark with requests, waitlist and check-ins, and each series with its past occurrences', async () => {
    const host = await t.login('+919876543211', 'Host');
    const a = await t.login('+919876543212', 'A');
    const b = await t.login('+919876543213', 'B');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Badminton', startsAt: new Date(Date.now() + 0.2 * 3_600_000), capacity: 2 });
    await req('POST', a.cookie, `/sparks/${id}/join`); // host + a = full
    await req('POST', b.cookie, `/sparks/${id}/join`); // b is waiting
    await req('POST', a.cookie, `/sparks/${id}/checkin`);

    const res = await req('GET', host.cookie, '/me/hosting');
    expect(res.statusCode).toBe(200);
    const upcoming = res.json().upcoming.find((s: { id: string }) => s.id === id);
    expect(upcoming).toMatchObject({ title: 'Badminton', joined: 2, capacity: 2, waiting: 1, checkedIn: 1 });
    expect(res.json()).toHaveProperty('series');
  });

  it('needs sign-in', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/me/hosting' })).statusCode).toBe(401);
  });
});

describe('quiet hours', () => {
  it('is quiet from 22:00 until 07:00 in the viewer\'s time zone', () => {
    const at = (iso: string) => new Date(iso);
    // 22:30 in Kolkata (UTC+5:30) is 17:00 UTC
    expect(isQuietHour(at('2026-11-12T17:00:00Z'), 'Asia/Kolkata')).toBe(true);
    // 07:00 is the end of quiet hours
    expect(isQuietHour(at('2026-11-12T01:30:00Z'), 'Asia/Kolkata')).toBe(false);
    // 06:59 is still quiet
    expect(isQuietHour(at('2026-11-12T01:29:00Z'), 'Asia/Kolkata')).toBe(true);
    // 12:00 is not
    expect(isQuietHour(at('2026-11-12T06:30:00Z'), 'Asia/Kolkata')).toBe(false);
  });

  it('falls back to Kolkata time for an unknown zone', () => {
    expect(isQuietHour(new Date('2026-11-12T17:00:00Z'), 'Not/AZone')).toBe(true);
  });

  it('saves the quiet-hours switch and time zone on the account', async () => {
    const me = await t.login('+919876543210', 'Me');
    const res = await req('PATCH', me.cookie, '/me', { quietHours: false, timezone: 'Europe/London' });
    expect(res.json()).toMatchObject({ quietHours: false, timezone: 'Europe/London' });
    expect((await req('GET', me.cookie, '/me')).json()).toMatchObject({ quietHours: false, timezone: 'Europe/London' });
    expect((await req('PATCH', me.cookie, '/me', { timezone: 'Not/AZone' })).statusCode).toBe(400);
  });
});
