import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { freeDeletedPhones } from '../src/jobs/retention';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const DAY = 86_400_000;

describe('Account deletion grace period', () => {
  it('restores a deleted account when the same number signs in within 30 days', async () => {
    const user = await t.login('+919800001601', 'Asha');
    await t.app.inject({ method: 'DELETE', url: '/api/me', headers: { cookie: user.cookie } });
    const again = await t.login('+919800001601', 'Asha');
    expect(again.userId).toBe(user.userId);
    const row = await t.deps.db.query('SELECT deleted_at, phone FROM users WHERE id = $1', [user.userId]);
    expect(row.rows[0].deleted_at).toBeNull();
    expect(row.rows[0].phone).toBe('+919800001601');
  });

  it('frees the number 30 days after deletion, so it is no longer recoverable', async () => {
    const user = await t.login('+919800001602', 'Ravi');
    await t.app.inject({ method: 'DELETE', url: '/api/me', headers: { cookie: user.cookie } });
    expect(await freeDeletedPhones(t.deps.db)).toBe(0);
    expect(await freeDeletedPhones(t.deps.db, new Date(Date.now() + 31 * DAY))).toBe(1);
    const row = await t.deps.db.query('SELECT phone FROM users WHERE id = $1', [user.userId]);
    expect(row.rows[0].phone).toBe(`deleted:${user.userId}`);
  });
});
