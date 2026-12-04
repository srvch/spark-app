import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { ICEBREAKERS } from '../src/modules/icebreakers/library';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const HOUR = 3_600_000;
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

/** An ended Spark that two people went to (checked in). */
async function endedSparkWithGuest(hostId: string, guestId: string, endedHoursAgo: number): Promise<string> {
  const id = await insertSpark(t.deps.db, { hostId, startsAt: new Date(Date.now() - (endedHoursAgo + 1) * HOUR), durationMin: 60, category: 'study' });
  await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status, checked_in_at) VALUES ($1, $2, 'joined', now())", [id, guestId]);
  await t.deps.db.query('UPDATE joins SET checked_in_at = now() WHERE spark_id = $1 AND user_id = $2', [id, hostId]);
  return id;
}

describe('Group photo on the recap', () => {
  it('lets the host add a photo within a day of the Spark ending, and shows it to people who came', async () => {
    const host = await t.login('+919800000601', 'Host');
    const guest = await t.login('+919800000602', 'Guest');
    const sparkId = await endedSparkWithGuest(host.userId, guest.userId, 2);

    const put = await t.app.inject({ method: 'PUT', url: `/api/sparks/${sparkId}/recap/photo`, headers: { cookie: host.cookie }, payload: { photo: PHOTO } });
    expect(put.statusCode).toBe(200);

    const recap = (await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}/recap`, headers: { cookie: guest.cookie } })).json();
    expect(recap.photo).toBe(PHOTO);
    expect(recap.canUploadPhoto).toBe(false);
  });

  it('refuses a photo from anyone but the host', async () => {
    const host = await t.login('+919800000603', 'Host');
    const guest = await t.login('+919800000604', 'Guest');
    const sparkId = await endedSparkWithGuest(host.userId, guest.userId, 2);

    const res = await t.app.inject({ method: 'PUT', url: `/api/sparks/${sparkId}/recap/photo`, headers: { cookie: guest.cookie }, payload: { photo: PHOTO } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('not_host');
  });

  it('refuses a photo once the day after the Spark has passed', async () => {
    const host = await t.login('+919800000605', 'Host');
    const guest = await t.login('+919800000606', 'Guest');
    const sparkId = await endedSparkWithGuest(host.userId, guest.userId, 30);

    const res = await t.app.inject({ method: 'PUT', url: `/api/sparks/${sparkId}/recap/photo`, headers: { cookie: host.cookie }, payload: { photo: PHOTO } });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('photo_window_closed');
  });
});

describe('Thank-yous on the recap (kudos)', () => {
  it('notifies the person thanked, once, and not for a repeat tap', async () => {
    const host = await t.login('+919800000607', 'Host');
    const guest = await t.login('+919800000608', 'Guest');
    const sparkId = await endedSparkWithGuest(host.userId, guest.userId, 2);

    await t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/kudos`, headers: { cookie: guest.cookie }, payload: { userId: host.userId } });
    await t.app.inject({ method: 'POST', url: `/api/sparks/${sparkId}/kudos`, headers: { cookie: guest.cookie }, payload: { userId: host.userId } });

    const { rows } = await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'thanks'", [host.userId]);
    expect(rows[0].n).toBe(1);
  });
});

describe('Icebreakers', () => {
  it('shows the host’s own question to the Spark’s members, and keeps it from strangers', async () => {
    const host = await t.login('+919800000609', 'Host');
    const member = await t.login('+919800000610', 'Member');
    const stranger = await t.login('+919800000611', 'Stranger');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * HOUR), category: 'cowork' });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [sparkId, member.userId]);
    await t.deps.db.query('UPDATE sparks SET icebreaker = $2 WHERE id = $1', [sparkId, 'What are you shipping this week?']);

    const asMember = (await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}`, headers: { cookie: member.cookie } })).json();
    expect(asMember.icebreaker).toBe('What are you shipping this week?');

    const asStranger = (await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}`, headers: { cookie: stranger.cookie } })).json();
    expect(asStranger.icebreaker).toBeUndefined();
  });

  it('picks a question from the category list when the host wrote none, and it is the same each time', async () => {
    const host = await t.login('+919800000612', 'Host');
    const member = await t.login('+919800000613', 'Member');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * HOUR), category: 'study' });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [sparkId, member.userId]);

    const first = (await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}`, headers: { cookie: member.cookie } })).json();
    const second = (await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}`, headers: { cookie: member.cookie } })).json();
    expect(ICEBREAKERS.study).toContain(first.icebreaker);
    expect(second.icebreaker).toBe(first.icebreaker);
  });
});
