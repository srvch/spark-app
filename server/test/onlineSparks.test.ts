import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, completeProfile, insertSpark, makePro, type TestCtx } from './helpers';
import { meetingUrlOk } from '../src/modules/sparks/place';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const HOUR = 3_600_000;
const BLR = { lat: 12.9716, lng: 77.5946 };
const DELHI = { lat: 28.6139, lng: 77.209 };

/** An online Spark: created as an in-person one, then switched, so it has a real place row too. */
async function onlineSpark(hostId: string, startsAt: Date, url = 'https://meet.google.com/abc-defg-hij'): Promise<string> {
  const id = await insertSpark(t.deps.db, { hostId, startsAt, lat: BLR.lat, lng: BLR.lng, title: 'Online coding session' });
  await t.deps.db.query("UPDATE sparks SET format = 'online', meeting_url = $2, area_label = 'Online', venue_text = NULL WHERE id = $1", [id, url]);
  return id;
}

describe('Meeting link check', () => {
  it('accepts Google Meet, Zoom and Teams over https, and refuses anything else', () => {
    expect(meetingUrlOk('https://meet.google.com/abc-defg-hij')).toContain('meet.google.com');
    expect(meetingUrlOk('https://us02web.zoom.us/j/123456')).toContain('zoom.us');
    expect(() => meetingUrlOk('http://meet.google.com/abc')).toThrow();
    expect(() => meetingUrlOk('https://meet.google.com.evil.io/abc')).toThrow();
    expect(() => meetingUrlOk('https://example.com/room')).toThrow();
    expect(() => meetingUrlOk('not a link')).toThrow();
  });
});

describe('Online Sparks', () => {
  it('creates an online Spark from a meeting link, and refuses a bad link or a missing venue in person', async () => {
    const host = await t.login('+919800000501', 'Host');
    await completeProfile(t.deps.db, host.userId);
    await makePro(t.deps.db, host.userId);
    const startsAt = new Date(Date.now() + 2 * HOUR).toISOString();
    const base = { title: 'Coding session', category: 'study', lat: BLR.lat, lng: BLR.lng, durationMin: 60, capacity: 5, joinMode: 'instant', startsAt };

    const ok = await t.app.inject({
      method: 'POST', url: '/api/sparks', headers: { cookie: host.cookie },
      payload: { ...base, format: 'online', meetingUrl: 'https://meet.google.com/abc-defg-hij' },
    });
    expect(ok.statusCode).toBe(201);

    const bad = await t.app.inject({
      method: 'POST', url: '/api/sparks', headers: { cookie: host.cookie },
      payload: { ...base, format: 'online', meetingUrl: 'https://example.com/room' },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code ?? bad.json().error).toBeTruthy();

    const noVenue = await t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie: host.cookie }, payload: { ...base, areaLabel: 'HSR', venueText: '' } });
    expect(noVenue.statusCode).toBe(422);
  });

  it('shows online Sparks everywhere, and in-person ones only near the viewer', async () => {
    const host = await t.login('+919800000502', 'Host');
    const viewer = await t.login('+919800000503', 'Viewer');
    const soon = new Date(Date.now() + 2 * HOUR);
    const online = await onlineSpark(host.userId, soon);
    const local = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: soon, lat: BLR.lat, lng: BLR.lng, title: 'Local walk' });
    const feed = (await t.app.inject({ method: 'GET', url: `/api/sparks/feed?lat=${DELHI.lat}&lng=${DELHI.lng}&radiusM=5000`, headers: { cookie: viewer.cookie } })).json();
    const ids = (feed.items ?? feed).map((s: { id: string }) => s.id);
    expect(ids).toContain(online);
    expect(ids).not.toContain(local);
  });

  it('shows the meeting link only to people who joined, and only near the start time', async () => {
    const host = await t.login('+919800000504', 'Host');
    const guest = await t.login('+919800000505', 'Guest');
    const soon = await onlineSpark(host.userId, new Date(Date.now() + 30 * 60_000));
    const later = await onlineSpark(host.userId, new Date(Date.now() + 10 * HOUR));
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined'), ($3, $2, 'joined')", [soon, guest.userId, later]);

    const outsider = await t.login('+919800000506', 'Outsider');
    const hidden = (await t.app.inject({ method: 'GET', url: `/api/sparks/${soon}`, headers: { cookie: outsider.cookie } })).json();
    expect(hidden.meetingUrl).toBeUndefined();

    const shown = (await t.app.inject({ method: 'GET', url: `/api/sparks/${soon}`, headers: { cookie: guest.cookie } })).json();
    expect(shown.meetingUrl).toBe('https://meet.google.com/abc-defg-hij');
    expect(shown.format).toBe('online');

    const early = (await t.app.inject({ method: 'GET', url: `/api/sparks/${later}`, headers: { cookie: guest.cookie } })).json();
    expect(early.meetingUrl).toBeUndefined();
  });

  it('refuses check-in and location sharing at an online Spark', async () => {
    const host = await t.login('+919800000507', 'Host');
    const guest = await t.login('+919800000508', 'Guest');
    const id = await onlineSpark(host.userId, new Date(Date.now() - 10 * 60_000));
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    const arrive = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/arrive`, headers: { cookie: guest.cookie }, payload: BLR });
    expect(arrive.statusCode).toBe(422);
    expect(arrive.json().code ?? arrive.json().error).toBe('online_spark');
    const share = await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/safety-share`, headers: { cookie: guest.cookie }, payload: {} });
    expect(share.statusCode).toBe(422);
  });
});
