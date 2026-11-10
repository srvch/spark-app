import { StaticGeocoder } from '../src/lib/geocoder';
import { describe, expect, it } from 'vitest';
import { assertProductionConfig, computeIsDevLike, config, parseTrustProxy } from '../src/config';
import { buildApp } from '../src/app';
import { createPool } from '../src/db';
import { createRedis } from '../src/redis';
import { ConsoleSms } from '../src/lib/sms';
import { FakePush } from '../src/lib/push';
import type { Deps } from '../src/deps';

describe('parseTrustProxy', () => {
  it('defaults to false', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
  });
  it('parses true, hop counts, and address lists', () => {
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('10.0.0.0/8,127.0.0.1')).toBe('10.0.0.0/8,127.0.0.1');
  });
});

describe('computeIsDevLike', () => {
  it('is true only for development and test', () => {
    expect(computeIsDevLike('development')).toBe(true);
    expect(computeIsDevLike('test')).toBe(true);
    expect(computeIsDevLike('production')).toBe(false);
    expect(computeIsDevLike(undefined)).toBe(false);
    expect(computeIsDevLike('staging')).toBe(false);
  });
});

const goodProd = {
  isDevLike: false,
  jwtSecret: 'x'.repeat(40),
  smsDriver: 'msg91',
  msg91AuthKey: 'key',
  msg91TemplateId: 'tpl',
  adminPhones: ['+919000000001'],
};

describe('assertProductionConfig', () => {
  it('lists every problem for an all-default production config', () => {
    const bad = {
      isDevLike: false,
      jwtSecret: 'dev-secret-change-me',
      smsDriver: 'console',
      msg91AuthKey: '',
      msg91TemplateId: '',
      adminPhones: [] as string[],
    };
    let message = '';
    try {
      assertProductionConfig(bad);
    } catch (e) {
      message = (e as Error).message;
    }
    for (const needle of ['JWT_SECRET', 'SMS_DRIVER', 'MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID', 'ADMIN_PHONES']) {
      expect(message).toContain(needle);
    }
  });
  it('rejects short secrets', () => {
    expect(() => assertProductionConfig({ ...goodProd, jwtSecret: 'short' })).toThrow(/JWT_SECRET/);
  });
  it('treats an unset NODE_ENV (isDevLike false) as production', () => {
    expect(() => assertProductionConfig({ ...goodProd, smsDriver: 'console' })).toThrow(/SMS_DRIVER/);
  });
  it('passes with a valid production config', () => {
    expect(() => assertProductionConfig(goodProd)).not.toThrow();
  });
  it('never throws in dev-like environments', () => {
    expect(() =>
      assertProductionConfig({ ...goodProd, isDevLike: true, jwtSecret: '', smsDriver: 'console', adminPhones: [] }),
    ).not.toThrow();
  });
});

describe('dev OTP route', () => {
  async function build(exposeDevOtp?: boolean) {
    const sms = new ConsoleSms();
    const deps: Deps = { db: createPool(config.databaseUrl), redis: createRedis(config.redisUrl), sms, push: new FakePush(), geocoder: new StaticGeocoder() };
    const app = await buildApp(deps, exposeDevOtp === undefined ? undefined : { exposeDevOtp });
    return { app, deps };
  }
  it.each([
    [true, 200],
    [false, 404],
  ])('exposeDevOtp=%s -> %s', async (flag, status) => {
    const { app, deps } = await build(flag);
    const res = await app.inject({ method: 'GET', url: '/api/dev/otp/+919876543210' });
    expect(res.statusCode).toBe(status);
    await app.close();
    await deps.db.end();
    deps.redis.disconnect();
  });
  it('defaults to exposed under test (dev-like) config', async () => {
    const { app, deps } = await build();
    expect((await app.inject({ method: 'GET', url: '/api/dev/otp/+919876543210' })).statusCode).toBe(200);
    await app.close();
    await deps.db.end();
    deps.redis.disconnect();
  });
});
