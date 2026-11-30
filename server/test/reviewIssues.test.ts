import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { config } from '../src/config';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

/** A Spark that already ended, with one member who joined it. */
async function endedSpark(hostId: string, memberId: string): Promise<string> {
  const id = await insertSpark(t.deps.db, { hostId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
  await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, memberId]);
  return id;
}
const review = (cookie: string, id: string, payload: unknown) =>
  t.app.inject({ method: 'POST', url: `/api/sparks/${id}/review`, headers: { cookie }, payload: payload as object });
const reviews = (cookie: string, id: string) => t.app.inject({ method: 'GET', url: `/api/sparks/${id}/reviews`, headers: { cookie } });

describe('Review issue tags', () => {
  it('keeps the issue tags private: the host sees counts, other members do not', async () => {
    const host = await t.login('+919800000031', 'Host');
    const member = await t.login('+919800000032', 'Member');
    const other = await t.login('+919800000033', 'Other');
    const id = await endedSpark(host.userId, member.userId);
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, other.userId]);

    expect((await review(member.cookie, id, { rating: 2, comment: 'Too cold', issues: ['venue', 'venue', 'timing'] })).statusCode).toBe(200);
    await review(other.cookie, id, { rating: 4, issues: [] });

    const asHost = (await reviews(host.cookie, id)).json();
    expect(asHost.feedback).toEqual({ total: 1, tags: { venue: 1, timing: 1, host: 0, people: 0, safety: 0, other: 0 } });

    const asMember = (await reviews(member.cookie, id)).json();
    expect(asMember.feedback).toBeNull();
    expect(asMember.reviews.every((r: Record<string, unknown>) => !('issues' in r))).toBe(true);
    expect(asMember.count).toBe(2);
  });

  it('shows the counts to an admin', async () => {
    const host = await t.login('+919800000034', 'Host');
    const member = await t.login('+919800000035', 'Member');
    const admin = await t.login('+919800000036', 'Admin');
    config.adminPhones.push('+919800000036');
    const id = await endedSpark(host.userId, member.userId);
    // Reading reviews needs membership, so the admin is also a joined member here.
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, admin.userId]);
    await review(member.cookie, id, { rating: 1, issues: ['safety'] });
    expect((await reviews(admin.cookie, id)).json().feedback?.tags.safety).toBe(1);
  });

  it('rejects an unknown issue tag', async () => {
    const host = await t.login('+919800000037', 'Host');
    const member = await t.login('+919800000038', 'Member');
    const id = await endedSpark(host.userId, member.userId);
    const res = await review(member.cookie, id, { rating: 3, issues: ['weather'] });
    expect(res.statusCode).toBe(400);
  });
});
