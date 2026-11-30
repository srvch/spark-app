import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

async function joinAs(sparkId: string, userId: string): Promise<void> {
  await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [sparkId, userId]);
}

describe('SOS at a Spark', () => {
  it('lets a joined person alert the host, once, and tells the host when they are safe', async () => {
    const host = await t.login('+919800000301', 'Host');
    const guest = await t.login('+919800000302', 'Guest');
    const soon = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    await joinAs(soon, guest.userId);

    const first = await t.app.inject({
      method: 'POST',
      url: `/api/sparks/${soon}/sos`,
      headers: { cookie: guest.cookie },
      payload: { lat: 12.97, lng: 77.6 },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ ok: true, alreadyOpen: false });

    // A second press while the first is still open does not send the host a second alert.
    const again = await t.app.inject({ method: 'POST', url: `/api/sparks/${soon}/sos`, headers: { cookie: guest.cookie }, payload: {} });
    expect(again.json()).toEqual({ ok: true, alreadyOpen: true });

    const hostAlerts = await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'sos'", [host.userId]);
    expect(hostAlerts.rows[0].n).toBe(1);

    const open = await t.app.inject({ method: 'GET', url: `/api/sparks/${soon}/sos`, headers: { cookie: guest.cookie } });
    expect(open.json()).toEqual({ open: true });

    const safe = await t.app.inject({ method: 'POST', url: `/api/sparks/${soon}/sos/resolve`, headers: { cookie: guest.cookie }, payload: {} });
    expect(safe.json()).toEqual({ ok: true, wasOpen: true });
    const safeNote = await t.deps.db.query("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'sos_resolved'", [host.userId]);
    expect(safeNote.rows[0].n).toBe(1);
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${soon}/sos`, headers: { cookie: guest.cookie } })).json()).toEqual({ open: false });
  });

  it('refuses people who have not joined, and times outside the Spark window', async () => {
    const host = await t.login('+919800000303', 'Host');
    const outsider = await t.login('+919800000304', 'Outsider');
    const soon = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    const notJoined = await t.app.inject({ method: 'POST', url: `/api/sparks/${soon}/sos`, headers: { cookie: outsider.cookie }, payload: {} });
    expect(notJoined.statusCode).toBe(403);

    const far = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 10 * 3_600_000) });
    await joinAs(far, outsider.userId);
    const tooEarly = await t.app.inject({ method: 'POST', url: `/api/sparks/${far}/sos`, headers: { cookie: outsider.cookie }, payload: {} });
    expect(tooEarly.statusCode).toBe(422);
  });

  it('does not tell the host when nothing was open to resolve', async () => {
    const host = await t.login('+919800000305', 'Host');
    const guest = await t.login('+919800000306', 'Guest');
    const soon = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    await joinAs(soon, guest.userId);
    const res = await t.app.inject({ method: 'POST', url: `/api/sparks/${soon}/sos/resolve`, headers: { cookie: guest.cookie }, payload: {} });
    expect(res.json()).toEqual({ ok: true, wasOpen: false });
  });
});

describe('Terms and privacy pages', () => {
  it('serves the terms and the privacy policy on the web origin, and they link to each other', async () => {
    const terms = await t.app.inject({ method: 'GET', url: '/terms' });
    expect(terms.statusCode).toBe(200);
    expect(terms.body).toContain('Terms of use');
    expect(terms.body).toContain('href="/privacy"');
    const privacy = await t.app.inject({ method: 'GET', url: '/privacy' });
    expect(privacy.statusCode).toBe(200);
    expect(privacy.body).toContain('Privacy policy');
    expect(privacy.body).toContain('href="/terms"');
  });
});
