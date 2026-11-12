import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const me = (cookie: string) => t.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
const patch = (cookie: string, payload: Record<string, unknown>) => t.app.inject({ method: 'PATCH', url: '/api/me', headers: { cookie }, payload });

describe('notification settings and onboarding on /me', () => {
  it('defaults: reminders and chat alerts on, not onboarded', async () => {
    const u = await t.login('+919876543210', 'U');
    expect((await me(u.cookie)).json()).toMatchObject({ notifyReminders: true, notifyChat: true, onboarded: false });
  });

  it('saves the switches independently', async () => {
    const u = await t.login('+919876543210', 'U');
    expect((await patch(u.cookie, { notifyReminders: false })).statusCode).toBe(200);
    expect((await me(u.cookie)).json()).toMatchObject({ notifyReminders: false, notifyChat: true });
    await patch(u.cookie, { notifyChat: false });
    expect((await me(u.cookie)).json()).toMatchObject({ notifyReminders: false, notifyChat: false });
    await patch(u.cookie, { notifyReminders: true, notifyChat: true });
    expect((await me(u.cookie)).json()).toMatchObject({ notifyReminders: true, notifyChat: true });
  });

  it('marks onboarding done once, and keeps the first time', async () => {
    const u = await t.login('+919876543210', 'U');
    await patch(u.cookie, { onboarded: true });
    const first = (await t.deps.db.query('SELECT onboarded_at FROM users WHERE id = $1', [u.userId])).rows[0].onboarded_at;
    expect(first).not.toBeNull();
    expect((await me(u.cookie)).json().onboarded).toBe(true);
    await patch(u.cookie, { onboarded: true });
    const again = (await t.deps.db.query('SELECT onboarded_at FROM users WHERE id = $1', [u.userId])).rows[0].onboarded_at;
    expect(new Date(again).getTime()).toBe(new Date(first).getTime());
  });

  it('still renames, and updates several fields at once', async () => {
    const u = await t.login('+919876543210', 'U');
    expect((await patch(u.cookie, { displayName: ' New Name ', notifyChat: false })).json()).toMatchObject({ displayName: 'New Name' });
    expect((await me(u.cookie)).json()).toMatchObject({ displayName: 'New Name', notifyChat: false });
  });

  it('rejects empty updates and wrong types', async () => {
    const u = await t.login('+919876543210', 'U');
    for (const bad of [{}, { notifyChat: 'yes' }, { onboarded: false }, { displayName: '' }, { nonsense: 1 }]) {
      expect((await patch(u.cookie, bad)).statusCode, JSON.stringify(bad)).toBe(400);
    }
  });
});
