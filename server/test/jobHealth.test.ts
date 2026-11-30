import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';
import { runJob } from '../src/lib/jobHealth';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => {
  vi.restoreAllMocks();
  return t.close();
});

describe('Job health', () => {
  it('counts a failing step, keeps others running, and clears the count when it works again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const other = vi.fn(async () => undefined);
    for (let i = 0; i < 2; i++) await runJob(t.deps, 'demo', async () => { throw new Error('boom'); });
    await runJob(t.deps, 'other', other);
    expect(other).toHaveBeenCalled();

    const health = (await t.app.inject({ method: 'GET', url: '/api/admin/health', headers: { cookie: (await t.login('+919000000001', 'Admin')).cookie } })).json();
    expect(health.failing).toEqual([{ name: 'demo', consecutiveFailures: 2, lastError: 'boom' }]);

    await runJob(t.deps, 'demo', async () => undefined);
    const after = (await t.app.inject({ method: 'GET', url: '/api/admin/health', headers: { cookie: (await t.login('+919000000001', 'Admin')).cookie } })).json();
    expect(after.failing).toEqual([]);
  });

  it('answers the deep health check with the database and Redis status', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/health/deep' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, db: 'ok', redis: 'ok' });
  });
});
