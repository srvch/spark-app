import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Crash reports from the app', () => {
  it('accepts a report without sign-in, and lists it for admins only', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/client-errors', payload: { message: 'Cannot read property x', stack: 'at Foo', context: 'SparkScreen', appVersion: '1.0.0' } });
    expect(res.statusCode).toBe(201);
    const user = await t.login('+919800000061', 'Person');
    const asUser = await t.app.inject({ method: 'GET', url: '/api/admin/client-errors', headers: { cookie: user.cookie } });
    expect(asUser.statusCode).toBe(403);
  });

  it('rejects an empty message', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/client-errors', payload: { message: '' } });
    expect(res.statusCode).toBe(400);
  });
});
