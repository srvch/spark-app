import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { runReminders } from '../src/modules/reminders/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Online Spark reminders', () => {
  it('sends the 15-minute reminder to members of an online Spark, so they can join the call', async () => {
    const host = await t.login('+919800001901', 'Host');
    const guest = await t.login('+919800001902', 'Guest');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 10 * 60_000), title: 'Code review call' });
    await t.deps.db.query("UPDATE sparks SET format = 'online', meeting_url = 'https://meet.google.com/abc-defg-hij', area_label = 'Online', venue_text = NULL WHERE id = $1", [id]);
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);

    await runReminders(t.deps);
    const sent = await t.deps.db.query("SELECT user_id FROM notifications WHERE type = 'reminder_15' AND spark_id = $1", [id]);
    expect(sent.rows.map((r) => r.user_id)).toContain(guest.userId);
  });
});
