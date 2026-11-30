import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, makePro, type TestCtx } from './helpers';
import { assertTripDates, MAX_TRIP_DAYS } from '../src/modules/pro/travel';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const dayOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const trip = (overrides: Record<string, unknown> = {}) => ({
  label: 'Goa',
  lat: 15.2993,
  lng: 74.124,
  from: dayOffset(2),
  until: dayOffset(5),
  ...overrides,
});
const put = (cookie: string, payload: unknown) => t.app.inject({ method: 'PUT', url: '/api/me/travel', headers: { cookie }, payload: payload as object });
const get = (cookie: string) => t.app.inject({ method: 'GET', url: '/api/me/travel', headers: { cookie } });

describe('Travel mode', () => {
  it('is for Host Pro only', async () => {
    const free = await t.login('+919800000011', 'Free');
    const res = await put(free.cookie, trip());
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('pro_required');
    expect((await get(free.cookie)).json().trip).toBeNull();
  });

  it('saves a trip for Pro and returns it', async () => {
    const pro = await t.login('+919800000012', 'Pro');
    await makePro(t.deps.db, pro.userId);
    expect((await put(pro.cookie, trip())).statusCode).toBe(200);
    const { trip: saved } = (await get(pro.cookie)).json();
    expect(saved).toMatchObject({ label: 'Goa', from: dayOffset(2), until: dayOffset(5) });
  });

  it('forgets a trip once its last day has passed, and can be cleared', async () => {
    const pro = await t.login('+919800000013', 'Pro');
    await makePro(t.deps.db, pro.userId);
    await t.deps.db.query("UPDATE users SET travel_label='Old', travel_lat=1, travel_lng=1, travel_from=current_date - 5, travel_until=current_date - 1 WHERE id=$1", [pro.userId]);
    expect((await get(pro.cookie)).json().trip).toBeNull();
    await put(pro.cookie, trip());
    await t.app.inject({ method: 'DELETE', url: '/api/me/travel', headers: { cookie: pro.cookie } });
    expect((await get(pro.cookie)).json().trip).toBeNull();
  });

  it('refuses a trip that starts in the past, ends before it starts, or runs too long', async () => {
    const pro = await t.login('+919800000014', 'Pro');
    await makePro(t.deps.db, pro.userId);
    expect((await put(pro.cookie, trip({ from: dayOffset(-1) }))).json().code).toBe('trip_in_past');
    expect((await put(pro.cookie, trip({ from: dayOffset(4), until: dayOffset(2) }))).json().code).toBe('trip_dates');
    expect((await put(pro.cookie, trip({ from: dayOffset(1), until: dayOffset(MAX_TRIP_DAYS + 1) }))).json().code).toBe('trip_too_long');
    expect((await put(pro.cookie, trip({ from: 'next week' }))).statusCode).toBe(400);
  });

  it('allows a trip of exactly the maximum length', () => {
    expect(() => assertTripDates(dayOffset(1), dayOffset(MAX_TRIP_DAYS), dayOffset(0))).not.toThrow();
  });
});
