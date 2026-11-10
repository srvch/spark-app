import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const get = (url: string, cookie?: string) => t.app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });

describe('geocode routes', () => {
  it('require sign-in', async () => {
    expect((await get('/api/geocode/search?q=paris')).statusCode).toBe(401);
    expect((await get('/api/geocode/reverse?lat=1&lng=2')).statusCode).toBe(401);
  });

  it('search returns places and validates the query', async () => {
    const u = await t.login('+919876543210', 'U');
    const ok = await get('/api/geocode/search?q=paris', u.cookie);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual([{ name: 'paris', label: 'paris (test)', lat: 1, lng: 2 }]);
    expect((await get('/api/geocode/search?q=a', u.cookie)).statusCode).toBe(400);
    expect((await get('/api/geocode/search', u.cookie)).statusCode).toBe(400);
  });

  it('reverse returns a place or null, and validates coordinates', async () => {
    const u = await t.login('+919876543210', 'U');
    const ok = await get('/api/geocode/reverse?lat=12.97&lng=77.64', u.cookie);
    expect(ok.json()).toEqual({ name: 'Somewhere', label: 'Somewhere (test)', lat: 12.97, lng: 77.64 });
    expect((await get('/api/geocode/reverse?lat=91&lng=0', u.cookie)).statusCode).toBe(400);
  });

  it('rate-limits each user', async () => {
    const u = await t.login('+919876543210', 'U');
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await get('/api/geocode/search?q=abc', u.cookie)).statusCode;
    expect(last).toBe(429);
  });
});
