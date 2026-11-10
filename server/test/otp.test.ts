import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { checkOtp, consumeOtp, requestOtp, verifyOtp } from '../src/modules/auth/otp';

let t: TestCtx;
const phone = '+919876543210';
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('otp', () => {
  it('sends a 6-digit code and verifies it once', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const code = t.sms.lastCode(phone)!;
    expect(code).toMatch(/^\d{6}$/);
    await expect(verifyOtp(t.deps, phone, code)).resolves.toBeUndefined();
    await expect(verifyOtp(t.deps, phone, code)).rejects.toMatchObject({ code: 'otp_invalid' });
  });

  it('rejects a wrong code and locks after 3 attempts', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const code = t.sms.lastCode(phone)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 3; i++) {
      await expect(verifyOtp(t.deps, phone, wrong)).rejects.toMatchObject({ code: 'otp_invalid' });
    }
    await expect(verifyOtp(t.deps, phone, code)).rejects.toMatchObject({ code: 'otp_invalid' });
  });

  it('rate limits requests per phone (5/hour)', async () => {
    for (let i = 0; i < 5; i++) await requestOtp(t.deps, phone, `2.2.2.${i}`);
    await expect(requestOtp(t.deps, phone, '2.2.2.99')).rejects.toMatchObject({ status: 429 });
  });

  it('rate limits requests per IP (20/hour)', async () => {
    for (let i = 0; i < 20; i++) await requestOtp(t.deps, `+9198765${String(10000 + i)}`, '3.3.3.3');
    await expect(requestOtp(t.deps, '+919876599999', '3.3.3.3')).rejects.toMatchObject({ status: 429 });
  });

  it('rejects non-Indian or malformed numbers', async () => {
    await expect(requestOtp(t.deps, '+14155550123', '1.1.1.1')).rejects.toMatchObject({ code: 'invalid_phone' });
    await expect(requestOtp(t.deps, '9876543210', '1.1.1.1')).rejects.toMatchObject({ code: 'invalid_phone' });
  });

  it('repairs a rate-limit key that has no TTL', async () => {
    const key = `otp:rl:phone:${phone}`;
    await t.deps.redis.set(key, '5');
    expect(await t.deps.redis.ttl(key)).toBe(-1);
    await expect(requestOtp(t.deps, phone, '4.4.4.4')).rejects.toMatchObject({ status: 429 });
    expect(await t.deps.redis.ttl(key)).toBeGreaterThan(0);
  });

  it('repairs an attempts key that has no TTL', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const key = `otp:attempts:${phone}`;
    await t.deps.redis.set(key, '1');
    await expect(verifyOtp(t.deps, phone, '000000' === t.sms.lastCode(phone) ? '111111' : '000000')).rejects.toMatchObject({ code: 'otp_invalid' });
    expect(await t.deps.redis.ttl(key)).toBeGreaterThan(0);
  });

  it('checkOtp does not consume; consumeOtp is single-use', async () => {
    await requestOtp(t.deps, phone, '1.1.1.1');
    const code = t.sms.lastCode(phone)!;
    await expect(checkOtp(t.deps, phone, code)).resolves.toBeUndefined();
    await expect(checkOtp(t.deps, phone, code)).resolves.toBeUndefined();
    await expect(consumeOtp(t.deps, phone)).resolves.toBeUndefined();
    await expect(consumeOtp(t.deps, phone)).rejects.toMatchObject({ code: 'otp_invalid' });
  });
});
