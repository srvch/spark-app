import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
const phone = '+919876543210';
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('auth routes', () => {
  it('signs in via OTP, sets a session cookie, and returns /me', async () => {
    const { cookie, userId } = await t.login(phone, 'Asha');
    expect(cookie).toContain('spark_session=');
    const me = await t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ userId, phone, displayName: 'Asha' });
  });

  it('requires a display name for a new user', async () => {
    await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone } });
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { phone, code: t.sms.lastCode(phone) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('name_required');

    const retry = await t.app.inject({
      method: 'POST',
      url: '/api/auth/otp/verify',
      payload: { phone, code: t.sms.lastCode(phone), displayName: 'Asha' },
    });
    expect(retry.statusCode).toBe(200);
    expect(String(retry.headers['set-cookie'])).toContain('spark_session=');
    const { rows } = await t.deps.db.query('SELECT display_name FROM users WHERE phone = $1', [phone]);
    expect(rows[0].display_name).toBe('Asha');
  });

  it('keeps the same user on a second login', async () => {
    const a = await t.login(phone, 'Asha');
    const b = await t.login(phone);
    expect(b.userId).toBe(a.userId);
  });

  it('updates the display name', async () => {
    const { cookie } = await t.login(phone, 'Asha');
    const res = await t.app.inject({
      method: 'PATCH',
      url: '/api/me',
      headers: { cookie },
      payload: { displayName: 'Asha K' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().displayName).toBe('Asha K');
  });

  it('exposes the latest OTP on the dev endpoint when using the console driver', async () => {
    await t.app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone } });
    const res = await t.app.inject({ method: 'GET', url: `/api/dev/otp/${encodeURIComponent(phone)}` });
    expect(res.json().code).toBe(t.sms.lastCode(phone));
  });

  it('logout clears the cookie', async () => {
    const { cookie } = await t.login(phone, 'Asha');
    const res = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['set-cookie'])).toContain('spark_session=;');
  });

  it('returns 400 bad_request for a malformed JSON body', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/otp/request',
      headers: { 'content-type': 'application/json' },
      payload: '{bad json',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('bad_request');
  });
});
