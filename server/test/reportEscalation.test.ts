import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Report escalation', () => {
  it('puts a person reported by three people at the top of the admin queue, flagged', async () => {
    const target = await t.login('+919800000901', 'Target');
    const reporters = [await t.login('+919800000902', 'R1'), await t.login('+919800000903', 'R2'), await t.login('+919800000904', 'R3')];
    const other = await t.login('+919800000905', 'Other');
    const admin = await t.login('+919000000001', 'Admin');
    // Someone else is reported first, once, so the flag is what moves the target to the top.
    await t.app.inject({ method: 'POST', url: '/api/reports', headers: { cookie: reporters[0].cookie }, payload: { targetType: 'user', targetId: other.userId, reasonCode: 'spam' } });
    for (const r of reporters) {
      await t.app.inject({ method: 'POST', url: '/api/reports', headers: { cookie: r.cookie }, payload: { targetType: 'user', targetId: target.userId, reasonCode: 'harassment' } });
    }
    const queue = (await t.app.inject({ method: 'GET', url: '/api/admin/reports', headers: { cookie: admin.cookie } })).json();
    expect(queue[0].targetId).toBe(target.userId);
    expect(queue[0].reportCount).toBe(3);
    expect(queue[0].flagged).toBe(true);
    // The queue lists each report, so the target's rows come first and the single report about the other person comes last.
    expect(queue[queue.length - 1].targetId).toBe(other.userId);
    expect(queue[queue.length - 1].flagged).toBe(false);
  });
});
