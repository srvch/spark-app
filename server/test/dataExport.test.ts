import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Data export', () => {
  it('returns the signed-in person\'s own data as a file, without login or device secrets', async () => {
    const host = await t.login('+919800001101', 'Host');
    const me = await t.login('+919800001102', 'Me');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 5 * 3_600_000), title: 'Lake walk' });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, me.userId]);
    await t.deps.db.query('INSERT INTO messages (spark_id, user_id, body) VALUES ($1, $2, $3)', [id, me.userId, 'see you there']);
    await t.deps.db.query('UPDATE users SET calendar_token = $2 WHERE id = $1', [me.userId, 'secret-calendar-key']);

    const res = await t.app.inject({ method: 'GET', url: '/api/me/data', headers: { cookie: me.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    const body = res.json();
    expect(body.profile.phone).toBe('+919800001102');
    expect(body.joinedSparks[0].title).toBe('Lake walk');
    expect(body.messages[0].body).toBe('see you there');
    expect(res.body).not.toContain('secret-calendar-key');
    expect(res.body).not.toContain('calendar_token');
  });
});
