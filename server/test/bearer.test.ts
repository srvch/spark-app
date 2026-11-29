import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('mobile sign-in with a bearer token', () => {
  it('returns a token at sign-in that works as a Bearer header', async () => {
    await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: '+919876543210' } });
    const code = t.sms.lastCode('+919876543210');
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { phone: '+919876543210', code, displayName: 'Mobile' },
    });
    const { token, userId } = res.json();
    expect(typeof token).toBe('string');

    const me = await t.app.inject({ method: 'GET', url: `/api/users/${userId}`, headers: { authorization: `Bearer ${token}` } });
    expect(me.statusCode).toBe(200);
  });

  it('rejects a bad bearer token', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/users/00000000-0000-0000-0000-000000000000', headers: { authorization: 'Bearer nope' } });
    expect(res.statusCode).toBe(401);
  });
});
