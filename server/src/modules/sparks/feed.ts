import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { CATEGORIES } from './schema';
import { nearbyWhere, SUMMARY_COLS, toDetailBase, type NearbyQuery, type SparkSummary } from './service';

export const feedSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusM: z.coerce.number().min(100).max(50_000).default(5000),
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().max(80).optional(),
  when: z.enum(['any', 'now', 'today', 'weekend']).default('any'),
  verifiedOnly: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  hasSpots: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  sort: z.enum(['soonest', 'nearest', 'spots']).default('soonest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** Where the previous page ended. Opaque: pass back exactly what nextCursor returned. */
  cursor: z.string().max(1000).optional(),
});
export type FeedQuery = z.infer<typeof feedSchema>;

export interface FeedPage {
  items: SparkSummary[];
  nextCursor: string | null;
  /** How many Sparks match the filters in total, across all pages. */
  total: number;
}

// Every sort is a list of five keys, all ascending, ending with the Spark id so no two Sparks tie.
// Keys a sort doesn't need are constants, which keeps the row comparison the same shape for every sort.
const KEY_CASTS: Record<FeedQuery['sort'], string[]> = {
  soonest: ['timestamptz', 'int', 'timestamptz', 'float8', 'text'],
  nearest: ['float8', 'timestamptz', 'int', 'int', 'text'],
  spots: ['int', 'timestamptz', 'int', 'int', 'text'],
};

function keyExprs(sort: FeedQuery['sort'], distance: string, interest: string, freeSpots: string): string[] {
  if (sort === 'nearest') return [distance, 's.starts_at', '0::int', '0::int', 's.id::text'];
  if (sort === 'spots') return [`-${freeSpots}`, 's.starts_at', '0::int', '0::int', 's.id::text'];
  // Soonest day first; within a day, the viewer's interests first; then start time and distance.
  return [`date_trunc('day', s.starts_at)`, interest, 's.starts_at', distance, 's.id::text'];
}

function encodeCursor(sort: FeedQuery['sort'], values: unknown[]): string {
  return Buffer.from(JSON.stringify({ s: sort, v: values })).toString('base64url');
}

function decodeCursor(cursor: string, sort: FeedQuery['sort']): unknown[] {
  const invalid = () => new AppError(400, 'invalid_cursor', 'This list position is no longer valid. Start the list again.');
  let parsed: { s?: unknown; v?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    throw invalid();
  }
  if (parsed.s !== sort || !Array.isArray(parsed.v) || parsed.v.length !== 5) throw invalid();
  return parsed.v;
}

/**
 * One page of nearby Sparks, using keyset ("cursor") paging: each page starts just after the last
 * Spark the previous page ended on. Unlike offset paging, Sparks added or cancelled between pages
 * can't make a later page repeat or skip Sparks, and later pages cost the same as the first.
 */
export async function listFeed(deps: Deps, viewerId: string, q: FeedQuery): Promise<FeedPage> {
  const params: unknown[] = [q.lat, q.lng, q.radiusM, viewerId];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where = nearbyWhere(q as NearbyQuery, p);
  const distance = 'ST_Distance(s.fuzzed_point, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography)';
  const interest = '(CASE WHEN s.category IN (SELECT unnest(u.interests) FROM users u WHERE u.id = $4) THEN 0 ELSE 1 END)';
  const free = "(s.capacity - (SELECT count(*) FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined'))";
  const keys = keyExprs(q.sort, distance, interest, free);
  const from = `FROM sparks s JOIN users hu ON hu.id = s.host_id WHERE ${where.join(' AND ')}`;

  const { rows: countRows } = await deps.db.query(`SELECT count(*)::int AS n ${from}`, [...params]);
  const total = Number(countRows[0].n);

  let keyset = '';
  if (q.cursor) {
    const values = decodeCursor(q.cursor, q.sort);
    const casts = KEY_CASTS[q.sort];
    const placeholders = values.map((v, i) => `${p(v)}::${casts[i]}`);
    keyset = ` AND (${keys.join(', ')}) > (${placeholders.join(', ')})`;
  }
  const { rows } = await deps.db.query(
    `SELECT s.id, ${keys.map((k, i) => `${k} AS k${i}`).join(', ')}, ${distance} AS distance_m
     ${from}${keyset}
     ORDER BY ${keys.join(', ')}
     LIMIT ${p(q.limit)}`,
    params,
  );
  if (rows.length === 0) return { items: [], nextCursor: null, total };

  // Full summaries only for the Sparks on this page, in page order.
  const ids = rows.map((r) => r.id as string);
  const { rows: detail } = await deps.db.query(
    `SELECT ${SUMMARY_COLS}, ${distance} AS distance_m
     FROM sparks s JOIN users hu ON hu.id = s.host_id
     WHERE s.id = ANY($3::uuid[])`,
    [q.lat, q.lng, ids],
  );
  const byId = new Map(detail.map((r) => [r.id as string, r]));
  const items: SparkSummary[] = ids.map((id) => {
    const r = byId.get(id);
    if (!r) throw new Error(`feed: missing summary for ${id}`);
    return { ...toDetailBase(r), distanceM: Math.round(r.distance_m) };
  });

  const last = rows[rows.length - 1];
  const nextCursor = rows.length === q.limit ? encodeCursor(q.sort, [0, 1, 2, 3, 4].map((i) => last[`k${i}`])) : null;
  return { items, nextCursor, total };
}
