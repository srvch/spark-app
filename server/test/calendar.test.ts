import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildIcs } from '../src/modules/sparks/calendar';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const ics = (cookie: string | undefined, id: string) => t.app.inject({ method: 'GET', url: `/api/sparks/${id}/calendar.ics`, headers: cookie ? { cookie } : {} });
const join = (cookie: string, id: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });

describe('buildIcs', () => {
  const base = { id: 's1', title: 'Board, games; and snacks', description: 'Line one\nLine two', startsAt: '2026-11-13T18:30:00.000Z', endsAt: '2026-11-13T20:00:00.000Z', venueText: 'Cafe, 12th Main', areaLabel: 'Indiranagar', cancelled: false };

  it('is a valid single-event calendar with UTC times and two alarms', () => {
    const out = buildIcs(base);
    expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(out).toContain('DTSTART:20261113T183000Z');
    expect(out).toContain('DTEND:20261113T200000Z');
    expect(out).toContain('UID:s1@spark');
    expect(out).toContain('TRIGGER:-PT60M');
    expect(out).toContain('TRIGGER:-PT15M');
    expect(out.match(/BEGIN:VALARM/g)).toHaveLength(2);
  });

  it('escapes commas, semicolons and newlines in text', () => {
    const out = buildIcs(base);
    expect(out).toContain('SUMMARY:Board\\, games\; and snacks');
    expect(out).toContain('DESCRIPTION:Line one\\nLine two');
    expect(out).toContain('LOCATION:Cafe\\, 12th Main\\, Indiranagar');
  });

  it('folds long lines at 75 characters, as the format requires', () => {
    const out = buildIcs({ ...base, description: 'x'.repeat(300) });
    for (const line of out.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });

  it('marks a cancelled Spark', () => {
    expect(buildIcs({ ...base, cancelled: true })).toContain('STATUS:CANCELLED');
  });
});

describe('GET /sparks/:id/calendar.ics', () => {
  it('is for members only', async () => {
    const host = await t.login('+919876543210', 'Host');
    const ann = await t.login('+919876543211', 'Ann');
    const stranger = await t.login('+919876543212', 'Stranger');
    const id = await insertSpark(t.deps.db, { hostId: host.userId });
    await join(ann.cookie, id);
    expect((await ics(undefined, id)).statusCode).toBe(401);
    expect((await ics(stranger.cookie, id)).statusCode).toBe(403);
    expect((await ics(host.cookie, id)).statusCode).toBe(200);
    expect((await ics(ann.cookie, id)).statusCode).toBe(200);
    expect((await ics(host.cookie, '00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
  });

  it('downloads as a calendar file that includes the exact venue', async () => {
    const host = await t.login('+919876543210', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Study Jam' });
    const res = await ics(host.cookie, id);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body).toContain('SUMMARY:Study Jam');
    expect(res.body).toContain('Third Wave Coffee');
  });
});
