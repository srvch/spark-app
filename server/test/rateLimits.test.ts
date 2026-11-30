import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Action limits', () => {
  it('refuses the 21st report in an hour from the same person', async () => {
    const reporter = await t.login('+919800001301', 'Reporter');
    const target = await t.login('+919800001302', 'Target');
    const codes: number[] = [];
    for (let i = 0; i < 21; i++) {
      const res = await t.app.inject({ method: 'POST', url: '/api/reports', headers: { cookie: reporter.cookie }, payload: { targetType: 'user', targetId: target.userId, reasonCode: 'spam' } });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 20).every((c) => c !== 429)).toBe(true);
    expect(codes[20]).toBe(429);
  });

  it('refuses a 61st code check from one address within an hour', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 61; i++) {
      const res = await t.app.inject({ method: 'POST', url: '/api/auth/otp/verify', payload: { phone: '+919800001303', code: '000000' } });
      codes.push(res.statusCode);
    }
    expect(codes[60]).toBe(429);
    expect(codes[0]).not.toBe(429);
  });

  it('refuses SOS more than ten times in an hour', async () => {
    const host = await t.login('+919800001304', 'Host');
    const guest = await t.login('+919800001305', 'Guest');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    // Each press after the first is "already open", but still counts against the limit.
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/sos`, headers: { cookie: guest.cookie }, payload: {} });
      codes.push(res.statusCode);
    }
    expect(codes[10]).toBe(429);
  });
});
