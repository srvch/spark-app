import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { purgeExactLocations } from '../src/jobs/retention';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

describe('retention', () => {
  it('clears exact location and venue only for Sparks that ended over 30 days ago', async () => {
    const a = await t.login('+919876543210', 'Asha');
    const old = await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(31) });
    const recent = await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(10) });
    const upcoming = await insertSpark(t.deps.db, { hostId: a.userId });

    const cleared = await purgeExactLocations(t.deps.db);
    expect(cleared).toBe(1);

    const { rows } = await t.deps.db.query('SELECT id, exact_point IS NULL AS no_point, venue_text IS NULL AS no_venue FROM sparks');
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by[old]).toMatchObject({ no_point: true, no_venue: true });
    expect(by[recent]).toMatchObject({ no_point: false, no_venue: false });
    expect(by[upcoming]).toMatchObject({ no_point: false, no_venue: false });
  });

  it('is idempotent', async () => {
    const a = await t.login('+919876543210', 'Asha');
    await insertSpark(t.deps.db, { hostId: a.userId, startsAt: daysAgo(40) });
    expect(await purgeExactLocations(t.deps.db)).toBe(1);
    expect(await purgeExactLocations(t.deps.db)).toBe(0);
  });
});
