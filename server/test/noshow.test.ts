import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const ago = (min: number) => new Date(Date.now() - min * 60_000);
const mark = (cookie: string, sparkId: string, userId: string) =>
  t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/members/${userId}/no-show`, headers: { cookie } });

async function endedSparkWithMember() {
  const host = await t.login('+919876543210', 'Host');
  const guest = await t.login('+919876543211', 'Guest');
  // Started two hours ago and lasted an hour, so it has ended.
  const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: ago(120), durationMin: 60 });
  await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, guest.userId]);
  return { host, guest, sparkId };
}

describe('marking no-shows', () => {
  it('lets the host mark a member who never checked in, after the Spark ends', async () => {
    const { host, guest, sparkId } = await endedSparkWithMember();
    expect((await mark(host.cookie, sparkId, guest.userId)).statusCode).toBe(200);
    const row = (await t.deps.db.query('SELECT no_show_at FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, guest.userId])).rows[0];
    expect(row.no_show_at).not.toBeNull();
  });

  it('refuses before the Spark has ended', async () => {
    const host = await t.login('+919876543210', 'Host');
    const guest = await t.login('+919876543211', 'Guest');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: ago(10), durationMin: 60 });
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, guest.userId]);
    const res = await mark(host.cookie, sparkId, guest.userId);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('spark_not_ended');
  });

  it('only lets the host mark no-shows', async () => {
    const { guest, sparkId } = await endedSparkWithMember();
    expect((await mark(guest.cookie, sparkId, guest.userId)).statusCode).toBe(403);
  });

  it('does not mark someone who checked in', async () => {
    const { host, guest, sparkId } = await endedSparkWithMember();
    await t.deps.db.query('UPDATE joins SET checked_in_at = now() WHERE spark_id = $1 AND user_id = $2', [sparkId, guest.userId]);
    const res = await mark(host.cookie, sparkId, guest.userId);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('not_a_no_show');
  });

  it('shows attended and no-show counts on the public profile, and leaves attended out of no-shows', async () => {
    const { host, guest, sparkId } = await endedSparkWithMember();
    await mark(host.cookie, sparkId, guest.userId);
    const profile = await t.app.inject({ method: 'GET', url: `/api/users/${guest.userId}`, headers: { cookie: host.cookie } });
    expect(profile.json().reliability).toEqual({ attended: 0, noShows: 1 });
  });
});
