import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db';
import { config } from '../src/config';

const db = createPool(config.databaseUrl);
afterAll(() => db.end());

describe('schema', () => {
  it('has PostGIS and all tables', async () => {
    const { rows } = await db.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name`,
    );
    const names = rows.map((r) => r.table_name);
    for (const t of ['users', 'sparks', 'joins', 'notifications', 'push_subscriptions', 'reports', 'blocks']) {
      expect(names).toContain(t);
    }
    const ver = await db.query('SELECT postgis_version() AS v');
    expect(ver.rows[0].v).toBeTruthy();
  });
});
