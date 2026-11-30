import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Deleted accounts', () => {
  it('refuses the old sign-in token on every endpoint, not only on /me', async () => {
    const user = await t.login('+919800000051', 'Leaving');
    const before = await t.app.inject({ method: 'GET', url: '/api/sparks/mine', headers: { cookie: user.cookie } });
    expect(before.statusCode).toBe(200);
    await t.app.inject({ method: 'DELETE', url: '/api/me', headers: { cookie: user.cookie } });
    const after = await t.app.inject({ method: 'GET', url: '/api/sparks/mine', headers: { cookie: user.cookie } });
    expect(after.statusCode).toBe(401);
  });
});
