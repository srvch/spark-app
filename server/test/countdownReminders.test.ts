import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { runReminders } from '../src/modules/reminders/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Countdown reminders', () => {
  it('reminds a person going to a Spark one day before it starts, once', async () => {
    const host = await t.login('+919800000161', 'Host');
    const goer = await t.login('+919800000162', 'Goer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 23.5 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, goer.userId]);
    await runReminders(t.deps);
    const sent = (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'reminder_day'", [goer.userId])).rows[0].n;
    expect(sent).toBe(1);
    await runReminders(t.deps);
    const again = (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'reminder_day'", [goer.userId])).rows[0].n;
    expect(again).toBe(1);
  });

  it('does not send the day reminder for a Spark that starts in two days', async () => {
    const host = await t.login('+919800000163', 'Host');
    const goer = await t.login('+919800000164', 'Goer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 48 * 3_600_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, goer.userId]);
    await runReminders(t.deps);
    const sent = (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'reminder_day'", [goer.userId])).rows[0].n;
    expect(sent).toBe(0);
  });
});
