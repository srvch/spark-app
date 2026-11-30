import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { runSosEscalation } from '../src/modules/safety/escalation';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

async function notesFor(userId: string, sparkId: string): Promise<number> {
  const r = await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND spark_id = $2 AND type = 'sos'", [userId, sparkId]);
  return r.rows[0].n;
}

describe('SOS escalation', () => {
  it('tells the host and admins again after 15 minutes, once, and not for alerts already safe', async () => {
    const host = await t.login('+919800000801', 'Host');
    const guest = await t.login('+919800000802', 'Guest');
    const safe = await t.login('+919800000803', 'Safe');
    const admin = await t.login('+919000000001', 'Admin');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    const id2 = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000), title: 'Second' });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined'), ($3, $4, 'joined')", [id, guest.userId, id2, safe.userId]);
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/sos`, headers: { cookie: guest.cookie }, payload: {} });
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id2}/sos`, headers: { cookie: safe.cookie }, payload: {} });
    await t.app.inject({ method: 'POST', url: `/api/sparks/${id2}/sos/resolve`, headers: { cookie: safe.cookie }, payload: {} });

    // Too early: nothing escalates.
    expect(await runSosEscalation(t.deps)).toBe(0);

    // 20 minutes later: the open alert escalates, the resolved one does not.
    const later = new Date(Date.now() + 20 * 60_000);
    expect(await runSosEscalation(t.deps, later)).toBe(1);
    expect(await notesFor(host.userId, id)).toBe(2);
    expect(await notesFor(admin.userId, id)).toBe(1);
    // The resolved alert on the other Spark was not escalated.
    expect(await notesFor(host.userId, id2)).toBe(1);

    // Running again does not escalate the same alert twice.
    expect(await runSosEscalation(t.deps, later)).toBe(0);
    expect(await notesFor(host.userId, id)).toBe(2);
  });
});
