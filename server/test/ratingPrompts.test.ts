import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { runRatingPrompts } from '../src/modules/reminders/service';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const join = (sparkId: string, userId: string, extra = '') =>
  t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status${extra ? ', no_show_at' : ''}) VALUES ($1, $2, 'joined'${extra})`, [sparkId, userId]);
const ratedCount = async (userId: string) =>
  (await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'rate_spark'", [userId])).rows[0].n;

describe('Rating prompt after a Spark ends', () => {
  it('asks each person who went to an ended Spark once, not the host or no-shows', async () => {
    const host = await t.login('+919800000041', 'Host');
    const goer = await t.login('+919800000042', 'Goer');
    const noShow = await t.login('+919800000043', 'NoShow');
    const reviewer = await t.login('+919800000044', 'Reviewer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await join(id, goer.userId);
    await join(id, noShow.userId, ', now()');
    await join(id, reviewer.userId);
    await t.deps.db.query("INSERT INTO reviews (spark_id, reviewer_id, rating) VALUES ($1, $2, 4)", [id, reviewer.userId]);

    expect(await runRatingPrompts(t.deps)).toBe(1);
    expect(await ratedCount(goer.userId)).toBe(1);
    expect(await ratedCount(host.userId)).toBe(0);
    expect(await ratedCount(noShow.userId)).toBe(0);
    expect(await ratedCount(reviewer.userId)).toBe(0);
    // Running again does not ask twice.
    expect(await runRatingPrompts(t.deps)).toBe(0);
    expect(await ratedCount(goer.userId)).toBe(1);
  });

  it('does not ask about a Spark that has not ended yet', async () => {
    const host = await t.login('+919800000045', 'Host');
    const goer = await t.login('+919800000046', 'Goer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3_600_000), durationMin: 60 });
    await join(id, goer.userId);
    expect(await runRatingPrompts(t.deps)).toBe(0);
  });
});
