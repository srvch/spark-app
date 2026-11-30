import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';
import { purgeLiveLocations } from '../src/jobs/retention';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const DAY = 86_400_000;

describe('Location retention', () => {
  it('deletes shared locations three days after they end, and clears SOS locations after 90 days', async () => {
    const host = await t.login('+919800001001', 'Host');
    const guest = await t.login('+919800001002', 'Guest');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, startsAt: new Date(Date.now() + 30 * 60_000) });
    await t.deps.db.query("INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')", [id, guest.userId]);
    await t.deps.db.query(
      `INSERT INTO safety_shares (token, user_id, spark_id, expires_at, lat, lng) VALUES ($1, $2, $3, $4, 12.9, 77.6)`,
      ['a'.repeat(48), guest.userId, id, new Date(Date.now() - 4 * DAY)],
    );
    await t.deps.db.query(
      `INSERT INTO sos_alerts (user_id, spark_id, lat, lng, created_at) VALUES ($1, $2, 12.9, 77.6, $3)`,
      [guest.userId, id, new Date(Date.now() - 91 * DAY)],
    );
    await purgeLiveLocations(t.deps.db);
    const shares = await t.deps.db.query('SELECT count(*)::int AS n FROM safety_shares');
    expect(shares.rows[0].n).toBe(0);
    const sos = await t.deps.db.query('SELECT count(*)::int AS n, count(lat)::int AS with_location FROM sos_alerts');
    expect(sos.rows[0]).toEqual({ n: 1, with_location: 0 });
  });
});
