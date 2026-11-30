import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { purgeStaleGuests } from '../src/jobs/retention';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const DAY = 86_400_000;

describe('Guest accounts', () => {
  it('gives the same device its guest account back, and a new device a new one', async () => {
    const device = 'device-abcdef-123';
    const first = (await t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: { deviceId: device } })).json();
    const again = (await t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: { deviceId: device } })).json();
    expect(again.userId).toBe(first.userId);
    const other = (await t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: { deviceId: 'device-zzzzzz-999' } })).json();
    expect(other.userId).not.toBe(first.userId);
  });

  it('removes unused guests after 30 days, but keeps a guest who joined a Spark', async () => {
    const idle = (await t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: {} })).json();
    const active = (await t.app.inject({ method: 'POST', url: '/api/auth/guest', payload: {} })).json();
    const host = await t.login('+919800001501', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * DAY) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, active.userId]);
    await t.deps.db.query("UPDATE users SET created_at = now() - interval '31 days' WHERE id = ANY($1::uuid[])", [[idle.userId, active.userId]]);

    expect(await purgeStaleGuests(t.deps.db)).toBe(1);
    const left = await t.deps.db.query('SELECT id, deleted_at FROM users WHERE id = ANY($1::uuid[]) ORDER BY id', [[idle.userId, active.userId]]);
    const byId = new Map(left.rows.map((r) => [r.id, r.deleted_at]));
    expect(byId.get(idle.userId)).not.toBeNull();
    expect(byId.get(active.userId)).toBeNull();
  });
});
