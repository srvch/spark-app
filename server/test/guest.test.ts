import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { buildTestApp, completeProfile, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const guest = () => t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: {} });
const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const raw = res.headers['set-cookie'];
  return (Array.isArray(raw) ? raw[0] : String(raw)).split(';')[0];
};
const me = (cookie: string) => t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });

describe('guest mode', () => {
  it('starts a session with no phone number and a friendly generated name', async () => {
    const res = await guest();
    expect(res.statusCode).toBe(200);
    const profile = (await me(cookieOf(res))).json();
    expect(profile).toMatchObject({ phone: null, isGuest: true, isAdmin: false });
    expect(profile.displayName).toMatch(/^Guest \d{4}$/);
    expect(res.headers['set-cookie']).toContain('HttpOnly');
  });

  it('gives each guest their own account', async () => {
    const a = (await guest()).json().userId;
    const b = (await guest()).json().userId;
    expect(a).not.toBe(b);
  });

  it('real users are not guests', async () => {
    const u = await t.login('+919876543210', 'Real');
    expect((await me(u.cookie)).json()).toMatchObject({ isGuest: false, phone: '+919876543210' });
  });

  it('lets a guest browse, join and see their stats like anyone else', async () => {
    const host = await t.login('+919876543211', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    const signedIn = await guest();
    await completeProfile(t.deps.db, signedIn.json().userId);
    const g = cookieOf(signedIn);
    expect((await t.app.inject({ method: 'GET', url: '/api/sparks?lat=12.9716&lng=77.5946&radiusM=5000', headers: { cookie: g } })).json()).toHaveLength(1);
    expect((await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie: g }, payload: {} })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: '/api/me/stats', headers: { cookie: g } })).json()).toMatchObject({ hosted: 0, joined: 1 });
  });

  it('never grants admin access', async () => {
    const g = cookieOf(await guest());
    expect((await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: g } })).statusCode).toBe(403);
  });

  it('limits how many guest sessions one network can start per hour', async () => {
    let last = 200;
    for (let i = 0; i < 11; i++) last = (await guest()).statusCode;
    expect(last).toBe(429);
  });

  it('is off when guests are disabled', async () => {
    const app = await buildApp(t.deps, { allowGuests: false });
    const res = await app.inject({ method: 'POST', url: '/api/auth/guest', payload: {} });
    expect(res.statusCode).toBe(404);
    await app.close();
  });
});
