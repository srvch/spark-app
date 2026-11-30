import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { runRatingPrompts } from '../src/modules/reminders/service';
import type { DevicePushMessage } from '../src/lib/expoPush';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const TOKEN = 'ExponentPushToken[test-token-123]';

describe('Native push to the phone app', () => {
  it('sends to a registered phone, and removes a token Expo rejects', async () => {
    const sent: DevicePushMessage[] = [];
    let reject: string[] = [];
    t.deps.devicePush = {
      async send(messages) {
        sent.push(...messages);
        return reject;
      },
    };
    const host = await t.login('+919800000071', 'Host');
    const goer = await t.login('+919800000072', 'Goer');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() - 3 * 3_600_000), durationMin: 60 });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, goer.userId]);

    const reg = await t.app.inject({ method: 'POST', url: '/api/push/device', headers: { cookie: goer.cookie }, payload: { token: TOKEN } });
    expect(reg.statusCode).toBe(200);
    expect((await t.app.inject({ method: 'POST', url: '/api/push/device', headers: { cookie: goer.cookie }, payload: { token: 'not-a-token' } })).statusCode).toBe(400);

    expect(await runRatingPrompts(t.deps)).toBe(1);
    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe(TOKEN);
    expect(sent[0].title).toMatch(/^How was /);

    reject = [TOKEN];
    await t.deps.db.query("DELETE FROM reminders_sent WHERE user_id = $1", [goer.userId]);
    await runRatingPrompts(t.deps);
    const left = (await t.deps.db.query('SELECT count(*)::int AS n FROM device_tokens WHERE token = $1', [TOKEN])).rows[0].n;
    expect(left).toBe(0);
  });
});
