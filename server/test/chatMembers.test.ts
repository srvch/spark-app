import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const members = (cookie: string, sparkId: string) =>
  t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}/chat/members`, headers: { cookie } });

async function sparkWith(...guestIds: string[]) {
  const host = await t.login('+919876543210', 'Host');
  const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 3_600_000) });
  for (const g of guestIds) {
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, g]);
  }
  return { host, sparkId };
}

describe('chat members', () => {
  it('lists the host first, then joined members, with names and no phone numbers', async () => {
    const guest = await t.login('+919876543211', 'Guest');
    const { host, sparkId } = await sparkWith(guest.userId);
    const res = await members(guest.cookie, sparkId);
    expect(res.statusCode).toBe(200);
    const list = res.json().members;
    expect(list.map((m: { displayName: string }) => m.displayName)).toEqual(['Host', 'Guest']);
    expect(list[0]).toMatchObject({ userId: host.userId, isHost: true, isMe: false });
    expect(list[1]).toMatchObject({ userId: guest.userId, isHost: false, isMe: true });
    expect(JSON.stringify(list)).not.toContain('+9198');
  });

  it('hides people who are blocked either way', async () => {
    const guest = await t.login('+919876543211', 'Guest');
    const other = await t.login('+919876543212', 'Other');
    const { host, sparkId } = await sparkWith(guest.userId, other.userId);
    await t.deps.db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [host.userId, other.userId]);
    const names = (cookie: string) => members(cookie, sparkId).then((r) => r.json().members.map((m: { displayName: string }) => m.displayName));
    expect(await names(host.cookie)).toEqual(['Host', 'Guest']); // the blocker no longer sees Other
    expect(await names(guest.cookie)).toEqual(['Host', 'Guest', 'Other']); // a block only affects the two people in it
  });

  it('refuses people who are not in the Spark', async () => {
    const stranger = await t.login('+919876543211', 'Stranger');
    const { sparkId } = await sparkWith();
    const res = await members(stranger.cookie, sparkId);
    expect(res.statusCode).toBe(403);
  });
});
