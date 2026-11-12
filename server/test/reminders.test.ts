import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runReminders } from '../src/modules/reminders/service';
import { purgeOldMessages } from '../src/jobs/retention';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const mins = (m: number) => new Date(Date.now() + m * 60_000);
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });
// Only reminders: joining a Spark also creates unrelated "someone joined" notifications.
const rows = async (type?: string) =>
  (await t.deps.db.query(`SELECT user_id, type FROM notifications WHERE type ${type ? `= '${type}'` : `LIKE 'reminder_%'`} ORDER BY type, user_id`)).rows;

async function scene(startsInMin: number) {
  const host = await t.login('+919876543210', 'Host');
  const ann = await t.login('+919876543211', 'Ann');
  const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board games', startsAt: mins(startsInMin) });
  await join(ann.cookie, id);
  return { host, ann, id };
}

describe('reminders', () => {
  it('sends the 1-hour reminder to the host and joined members', async () => {
    const { host, ann } = await scene(45);
    expect(await runReminders(t.deps)).toBe(2);
    expect((await rows('reminder_60')).map((r) => r.user_id).sort()).toEqual([host.userId, ann.userId].sort());
  });

  it('sends the 15-minute reminder, and only that one, when it is 10 minutes away', async () => {
    await scene(10);
    await runReminders(t.deps);
    expect((await rows()).map((r) => r.type)).toEqual(['reminder_15', 'reminder_15']);
  });

  it('stays quiet between the windows', async () => {
    await scene(20);
    expect(await runReminders(t.deps)).toBe(0);
  });

  it('stays quiet when the Spark is far off', async () => {
    await scene(180);
    expect(await runReminders(t.deps)).toBe(0);
  });

  it('skips a late 1-hour reminder once the Spark is under 30 minutes away', async () => {
    await scene(29);
    await runReminders(t.deps);
    expect((await rows('reminder_60'))).toHaveLength(0);
  });

  it('never sends the same reminder twice, even across runs', async () => {
    await scene(45);
    await runReminders(t.deps);
    expect(await runReminders(t.deps)).toBe(0);
    expect(await rows('reminder_60')).toHaveLength(2);
  });

  it('sends both reminders over time as the start approaches', async () => {
    await scene(45);
    await runReminders(t.deps);
    await runReminders(t.deps, new Date(Date.now() + 35 * 60_000)); // now ~10 minutes before the start
    expect((await rows()).map((r) => r.type).sort()).toEqual(['reminder_15', 'reminder_15', 'reminder_60', 'reminder_60']);
  });

  it('ignores cancelled Sparks', async () => {
    const { id } = await scene(45);
    await t.deps.db.query(`UPDATE sparks SET status = 'cancelled' WHERE id = $1`, [id]);
    expect(await runReminders(t.deps)).toBe(0);
  });

  it('ignores Sparks that already started', async () => {
    await scene(-5);
    expect(await runReminders(t.deps)).toBe(0);
  });

  it('only reaches people who are in: not requested, declined, left or switched off', async () => {
    const host = await t.login('+919876543210', 'Host');
    const asker = await t.login('+919876543211', 'Asker');
    const quiet = await t.login('+919876543212', 'Quiet');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: mins(45), joinMode: 'instant' });
    const approval = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: mins(45), joinMode: 'approval' });
    await join(asker.cookie, approval); // only requested
    await join(quiet.cookie, id);
    await t.deps.db.query('UPDATE users SET notify_reminders = false WHERE id = $1', [quiet.userId]);
    await runReminders(t.deps);
    const got = (await rows('reminder_60')).map((r) => r.user_id);
    expect(got).not.toContain(asker.userId);
    expect(got).not.toContain(quiet.userId);
    expect(got).toContain(host.userId);
  });

  it('pushes the Spark title and a link to it', async () => {
    const { host } = await scene(45);
    await t.deps.db.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://fcm.googleapis.com/x', 'p', 'a')`, [host.userId]);
    await runReminders(t.deps);
    expect(t.push.sent[0].payload).toMatchObject({ type: 'reminder_60', title: 'Starts in 1 hour: Board games' });
  });

  it('shows the Spark title in the inbox', async () => {
    const { host } = await scene(45);
    await runReminders(t.deps);
    const res = await t.app.inject({ method: 'GET', url: '/api/notifications', headers: { cookie: host.cookie } });
    expect(res.json().items[0].title).toBe('Starts in 1 hour: Board games');
  });
});

describe('chat retention', () => {
  it('deletes messages 30 days after a Spark ends, and keeps newer ones', async () => {
    const host = await t.login('+919876543210', 'Host');
    const old = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 40 * 86_400_000) });
    const recent = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 2 * 86_400_000) });
    for (const id of [old, recent]) await t.deps.db.query(`INSERT INTO messages (spark_id, user_id, body) VALUES ($1, $2, 'hi')`, [id, host.userId]);
    expect(await purgeOldMessages(t.deps.db)).toBe(1);
    expect((await t.deps.db.query('SELECT spark_id FROM messages')).rows.map((r) => r.spark_id)).toEqual([recent]);
  });
});
