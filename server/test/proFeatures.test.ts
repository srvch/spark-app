import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, makePro, type TestCtx } from './helpers';
import { badgesFor } from '../src/lib/badges';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const LAT = 12.9716;
const LNG = 77.5946;
const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });
const get = (cookie: string | undefined, url: string) => t.app.inject({ method: 'GET', url: `/api${url}`, headers: cookie ? { cookie } : {} });
const send = (method: 'POST' | 'PATCH' | 'DELETE', cookie: string, url: string, payload?: unknown) =>
  t.app.inject({ method, url: `/api${url}`, headers: { cookie }, payload: payload ?? {} });

function sparkBody(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Evening run',
    description: '',
    category: 'fitness',
    lat: LAT,
    lng: LNG,
    areaLabel: 'Indiranagar',
    venueText: 'Cubbon Park gate',
    address: '',
    startsAt: hours(3).toISOString(),
    durationMin: 60,
    capacity: 6,
    joinMode: 'instant',
    skill: 'any',
    audience: 'everyone',
    ...overrides,
  };
}

const create = (cookie: string, overrides: Record<string, unknown> = {}) =>
  t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie }, payload: sparkBody(overrides) });

describe('Host Pro limits', () => {
  it('caps a free host at 8 people and a Pro host at 30', async () => {
    const free = await t.login('+919800000001', 'Free');
    const pro = await t.login('+919800000002', 'Pro');
    await makePro(t.deps.db, pro.userId);
    const tooMany = await create(free.cookie, { capacity: 9 });
    expect(tooMany.json().code).toBe('capacity_over_plan');
    expect((await create(free.cookie, { capacity: 8 })).statusCode).toBe(201);
    expect((await create(pro.cookie, { capacity: 30 })).statusCode).toBe(201);
  });

  it('lets a free host plan 24 hours ahead, and a Pro host 7 days ahead', async () => {
    const free = await t.login('+919800000001', 'Free');
    const pro = await t.login('+919800000002', 'Pro');
    await makePro(t.deps.db, pro.userId);
    const twoDays = hours(48).toISOString();
    expect((await create(free.cookie, { startsAt: twoDays })).json().code).toBe('start_too_far');
    expect((await create(pro.cookie, { startsAt: twoDays })).statusCode).toBe(201);
  });

  it('refuses repeating Sparks on the free plan', async () => {
    const free = await t.login('+919800000001', 'Free');
    const res = await send('POST', free.cookie, '/sparks', { ...sparkBody(), repeat: { every: 'week' } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('pro_required');
  });

  it('keeps the trial off until payments are connected', async () => {
    const u = await t.login('+919800000001', 'Trial');
    const res = await send('POST', u.cookie, '/me/plan/trial');
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('trial_unavailable');
    const plan = (await get(u.cookie, '/me/plan')).json();
    expect(plan.plan).toBe('free');
    expect(plan.trialAvailable).toBe(false);
  });
});

describe('featured Sparks and insights', () => {
  it('features a Spark for Pro hosts only, once a month', async () => {
    const free = await t.login('+919800000001', 'Free');
    const pro = await t.login('+919800000002', 'Pro');
    await makePro(t.deps.db, pro.userId);
    const freeSpark = await insertSpark(t.deps.db, { hostId: free.userId, startsAt: hours(3) });
    expect((await send('POST', free.cookie, `/sparks/${freeSpark}/feature`)).json().code).toBe('pro_required');
    const proSpark = await insertSpark(t.deps.db, { hostId: pro.userId, startsAt: hours(3) });
    expect((await send('POST', pro.cookie, `/sparks/${proSpark}/feature`)).statusCode).toBe(200);
    const again = await insertSpark(t.deps.db, { hostId: pro.userId, startsAt: hours(5) });
    expect((await send('POST', pro.cookie, `/sparks/${again}/feature`)).json().code).toBe('feature_limit');
  });

  it('shows host insights to Pro hosts only', async () => {
    const free = await t.login('+919800000001', 'Free');
    expect((await get(free.cookie, '/me/insights')).json().code).toBe('pro_required');
    const pro = await t.login('+919800000002', 'Pro');
    await makePro(t.deps.db, pro.userId);
    const res = await get(pro.cookie, '/me/insights');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ sparks: 0, joined: 0, repeatAttendees: 0 });
  });
});

describe('I am interested', () => {
  it('lets a non-member show interest, and the host sees who', async () => {
    const host = await t.login('+919800000001', 'Host');
    const fan = await t.login('+919800000002', 'Fan');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3) });
    expect((await send('POST', fan.cookie, `/sparks/${id}/interest`)).statusCode).toBe(200);
    const list = (await get(host.cookie, `/sparks/${id}/interested`)).json();
    expect(list.interested.map((i: { displayName: string }) => i.displayName)).toEqual(['Fan']);
    expect((await get(fan.cookie, `/sparks/${id}/interested`)).statusCode).toBe(403);
  });

  it('limits free users to 3 Sparks a day, and lets them take it back', async () => {
    const host = await t.login('+919800000001', 'Host');
    const fan = await t.login('+919800000002', 'Fan');
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(i + 2) }));
    for (let i = 0; i < 3; i++) expect((await send('POST', fan.cookie, `/sparks/${ids[i]}/interest`)).statusCode).toBe(200);
    expect((await send('POST', fan.cookie, `/sparks/${ids[3]}/interest`)).json().code).toBe('interest_limit');
    expect((await send('DELETE', fan.cookie, `/sparks/${ids[0]}/interest`)).json().interested).toBe(false);
  });

  it('refuses the host and people already going', async () => {
    const host = await t.login('+919800000001', 'Host');
    const member = await t.login('+919800000002', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3) });
    expect((await send('POST', host.cookie, `/sparks/${id}/interest`)).json().code).toBe('own_spark');
    await join(member.cookie, id);
    expect((await send('POST', member.cookie, `/sparks/${id}/interest`)).json().code).toBe('already_going');
  });

  it('lets the host invite someone who showed interest, once a day', async () => {
    const host = await t.login('+919800000001', 'Host');
    const fan = await t.login('+919800000002', 'Fan');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3), title: 'Board night' });
    await send('POST', fan.cookie, `/sparks/${id}/interest`);
    expect((await send('POST', host.cookie, `/sparks/${id}/interested/${fan.userId}/invite`)).statusCode).toBe(200);
    expect((await send('POST', host.cookie, `/sparks/${id}/interested/${fan.userId}/invite`)).json().code).toBe('already_invited');
    const { rows } = await t.deps.db.query(`SELECT type FROM notifications WHERE user_id = $1`, [fan.userId]);
    expect(rows.map((r) => r.type)).toContain('spark_invite');
  });
});

describe('share my plans', () => {
  it('lets a member share a link that a friend can open without signing in', async () => {
    const host = await t.login('+919800000001', 'Host');
    const member = await t.login('+919800000002', 'Member');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3) });
    await join(member.cookie, id);
    const shared = await send('POST', member.cookie, `/sparks/${id}/share`);
    expect(shared.statusCode).toBe(200);
    const { token } = shared.json();
    const friend = await get(undefined, `/plan-shares/${token}`);
    expect(friend.statusCode).toBe(200);
    expect(friend.json()).toMatchObject({ venueText: 'Third Wave Coffee, 12th Main', sharedBy: 'Member', hostName: 'Host' });
  });

  it('refuses people who are not going, and unknown links', async () => {
    const host = await t.login('+919800000001', 'Host');
    const stranger = await t.login('+919800000002', 'Stranger');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3) });
    expect((await send('POST', stranger.cookie, `/sparks/${id}/share`)).json().code).toBe('not_member');
    expect((await get(undefined, '/plan-shares/00000000000000000000000000000000')).statusCode).toBe(404);
  });
});

describe('profile prompts, badges and icebreakers', () => {
  it('saves up to three prompt answers and shows them with their questions', async () => {
    const u = await t.login('+919800000001', 'Asha');
    const saved = await send('PATCH', u.cookie, '/me', { prompts: [{ key: 'meet_spot', answer: 'Third Wave' }, { key: 'good_at', answer: 'Badminton' }] });
    expect(saved.statusCode).toBe(200);
    expect((await get(u.cookie, '/me')).json().prompts).toHaveLength(2);
    const pub = (await get(u.cookie, `/users/${u.userId}`)).json();
    expect(pub.prompts[0]).toMatchObject({ key: 'meet_spot', label: 'The best place to meet in my area is', answer: 'Third Wave' });
  });

  it('rejects unknown prompt questions', async () => {
    const u = await t.login('+919800000001', 'Asha');
    const res = await send('PATCH', u.cookie, '/me', { prompts: [{ key: 'favourite_colour', answer: 'Green' }] });
    expect(res.statusCode).toBe(400);
  });

  it('gives badges for showing up', () => {
    expect(badgesFor({ joined: 0, hosted: 0, checkedIn: 0, noShows: 0 })).toEqual([]);
    expect(badgesFor({ joined: 1, hosted: 0, checkedIn: 0, noShows: 0 }).map((b) => b.key)).toEqual(['first_spark']);
    expect(badgesFor({ joined: 6, hosted: 3, checkedIn: 10, noShows: 0 }).map((b) => b.key)).toEqual(['first_spark', 'regular', 'host', 'punctual']);
    expect(badgesFor({ joined: 6, hosted: 0, checkedIn: 10, noShows: 1 }).map((b) => b.key)).not.toContain('punctual');
  });

  it('suggests icebreakers to members only', async () => {
    const host = await t.login('+919800000001', 'Host');
    const member = await t.login('+919800000002', 'Member');
    const stranger = await t.login('+919800000003', 'Stranger');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: hours(3), category: 'study' });
    await join(member.cookie, id);
    const res = await get(member.cookie, `/sparks/${id}/icebreakers`);
    expect(res.json().suggestions).toHaveLength(3);
    expect((await get(stranger.cookie, `/sparks/${id}/icebreakers`)).statusCode).toBe(403);
  });
});
