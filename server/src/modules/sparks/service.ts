import { icebreakerFor } from '../icebreakers/library';
import { assertCanTakePart } from '../../lib/profile';
import { PLAN_LIMITS, planFor } from '../../lib/plans';
import type { PoolClient } from 'pg';
import { tx } from '../../db';
import { AppError } from '../../errors';
import { fuzzPoint } from '../../lib/fuzz';
import { assertNotSuspended } from '../../lib/suspension';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';
import { promoteWaitlist } from '../joins/service';
import type { Category, Repeat, SparkInput } from './schema';
import { placeFor } from './place';

const HOUR_MS = 3_600_000;


function assertStartWindow(startsAt: Date, now: Date, leadMs: number): void {
  if (startsAt.getTime() <= now.getTime()) throw new AppError(422, 'start_in_past', 'Start time must be in the future');
  if (startsAt.getTime() - now.getTime() > leadMs) {
    const window = leadMs > 24 * 3_600_000 ? 'within 7 days' : 'within the next 24 hours';
    throw new AppError(422, 'start_too_far', `Start time must be ${window}. Host Pro lets you plan up to 7 days ahead.`);
  }
}

// Numbers only (enforced by the parameter types); never pass strings into this helper.
const point = (lat: number, lng: number) => `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;

export async function createSpark(deps: Deps, hostId: string, input: SparkInput, now = new Date(), repeat?: Repeat): Promise<string> {
  await assertCanTakePart(deps.db, hostId, now);
  const f = fuzzPoint(input.lat, input.lng);
  const endsAt = new Date(input.startsAt.getTime() + input.durationMin * 60_000);

  return tx(deps.db, async (c) => {
    const { rows: me } = await c.query('SELECT plan, plan_until FROM users WHERE id = $1 FOR UPDATE', [hostId]);
    const plan = planFor(me[0], now);
    const limits = PLAN_LIMITS[plan];
    assertStartWindow(input.startsAt, now, limits.leadMs);
    if (input.capacity > limits.capacity) {
      throw new AppError(422, 'capacity_over_plan', `Free hosts can set up to ${PLAN_LIMITS.free.capacity} people. Host Pro allows up to ${PLAN_LIMITS.pro.capacity}.`);
    }
    await assertNotSuspended(c, hostId);
    // Sparks made in the last 24 hours. Repeats from a series do not count, since the host set those up once.
    const { rows: counts } = await c.query(
      `SELECT count(*)::int AS n FROM sparks WHERE host_id = $1 AND series_id IS NULL AND created_at > $2::timestamptz - interval '24 hours'`,
      [hostId, now],
    );
    if (counts[0].n >= limits.createdPerDay) {
      throw new AppError(429, 'host_limit', `You can create ${limits.createdPerDay} Spark${limits.createdPerDay === 1 ? '' : 's'} in 24 hours on your plan`);
    }
    if (input.audience === 'women_only') {
      const host = await c.query('SELECT gender FROM users WHERE id = $1', [hostId]);
      if (host.rows[0]?.gender !== 'woman') throw new AppError(403, 'host_not_woman', 'Only women can host a women-only Spark');
    }
    if (input.cover && plan !== 'pro') {
      throw new AppError(403, 'pro_required', 'Cover pictures are part of Host Pro');
    }
    if (repeat && limits.repeatingSeries === 0) {
      throw new AppError(403, 'pro_required', 'Repeating Sparks are part of Host Pro');
    }
    const place = placeFor(input);
    const { rows } = await c.query(
      `INSERT INTO sparks (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
         starts_at, duration_min, ends_at, capacity, join_mode, skill, audience, address, cover, format, meeting_url, icebreaker)
       VALUES ($1, $2, $3, $4, ${point(input.lat, input.lng)}, ${point(f.lat, f.lng)}, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING id`,
      [
        hostId, input.title, input.description, input.category, place.areaLabel, place.venueText,
        input.startsAt, input.durationMin, endsAt, input.capacity, input.joinMode, input.skill, input.audience, input.address || null, input.cover ?? null,
        place.format, place.meetingUrl, input.icebreaker?.trim() || null,
      ],
    );
    await c.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [rows[0].id, hostId]);
    if (repeat) {
      const { rows: active } = await c.query(`SELECT count(*)::int AS n FROM spark_series WHERE host_id = $1 AND status = 'active'`, [hostId]);
      if (active[0].n >= limits.repeatingSeries) throw new AppError(429, 'series_limit', `You can run up to ${limits.repeatingSeries} repeating Sparks`);
      const next = new Date(input.startsAt.getTime() + 7 * 86_400_000);
      const { rows: series } = await c.query(
        `INSERT INTO spark_series (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
           duration_min, capacity, join_mode, skill, audience, next_starts_at, remaining, format, meeting_url)
         SELECT host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
           duration_min, capacity, join_mode, skill, audience, $2, $3, format, meeting_url FROM sparks WHERE id = $1 RETURNING id`,
        [rows[0].id, next, repeat.times ? repeat.times - 1 : null],
      );
      await c.query('UPDATE sparks SET series_id = $1 WHERE id = $2', [series[0].id, rows[0].id]);
    }
    return rows[0].id as string;
  });
}

async function lockHostedSpark(c: PoolClient, hostId: string, sparkId: string, now: Date) {
  const { rows } = await c.query('SELECT * FROM sparks WHERE id = $1 FOR UPDATE', [sparkId]);
  const spark = rows[0];
  if (!spark) throw new AppError(404, 'not_found', 'Spark not found');
  if (spark.host_id !== hostId) throw new AppError(403, 'forbidden', 'Only the host can do this');
  if (spark.status !== 'active' || new Date(spark.ends_at) <= now) {
    throw new AppError(410, 'spark_closed', 'This Spark is cancelled or has ended');
  }
  return spark;
}

export async function updateSpark(
  deps: Deps,
  hostId: string,
  sparkId: string,
  patch: Partial<SparkInput>,
  now = new Date(),
): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    const spark = await lockHostedSpark(c, hostId, sparkId, now);

    const startsAt = patch.startsAt ?? new Date(spark.starts_at);
    const durationMin = patch.durationMin ?? spark.duration_min;
    if (patch.startsAt) {
      const { rows: me } = await c.query('SELECT plan, plan_until FROM users WHERE id = $1', [hostId]);
      assertStartWindow(patch.startsAt, now, PLAN_LIMITS[planFor(me[0], now)].leadMs);
    }

    if (patch.capacity !== undefined) {
      const { rows } = await c.query(`SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'joined'`, [sparkId]);
      if (patch.capacity < rows[0].n) {
        throw new AppError(422, 'capacity_below_joined', 'Capacity cannot be lower than people already joined');
      }
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    const set = (col: string, val: unknown) => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}`);
    };
    if (patch.title !== undefined) set('title', patch.title);
    if (patch.description !== undefined) set('description', patch.description);
    if (patch.category !== undefined) set('category', patch.category);
    if (patch.areaLabel !== undefined) set('area_label', patch.areaLabel);
    if (patch.venueText !== undefined) set('venue_text', patch.venueText);
    if (patch.address !== undefined) set('address', patch.address || null);
    if (patch.joinMode !== undefined) set('join_mode', patch.joinMode);
    if (patch.capacity !== undefined) set('capacity', patch.capacity);
    if (patch.startsAt !== undefined || patch.durationMin !== undefined) {
      set('starts_at', startsAt);
      set('duration_min', durationMin);
      set('ends_at', new Date(startsAt.getTime() + durationMin * 60_000));
    }
    if (patch.lat !== undefined && patch.lng !== undefined) {
      const f = fuzzPoint(patch.lat, patch.lng);
      sets.push(`exact_point = ${point(patch.lat, patch.lng)}`);
      sets.push(`fuzzed_point = ${point(f.lat, f.lng)}`);
    }
    if (sets.length === 0) return;
    sets.push('updated_at = now()');
    vals.push(sparkId);
    await c.query(`UPDATE sparks SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
    // A bigger capacity opens places: move waiting people in.
    if (patch.capacity !== undefined) await promoteWaitlist(c, notify, sparkId, spark.title);

    const material =
      patch.startsAt !== undefined || patch.durationMin !== undefined || patch.venueText !== undefined ||
      patch.lat !== undefined || patch.capacity !== undefined || patch.areaLabel !== undefined;
    if (material) {
      const { rows } = await c.query(
        `SELECT user_id FROM joins WHERE spark_id = $1 AND status = 'joined' AND user_id <> $2`,
        [sparkId, hostId],
      );
      for (const r of rows) notify({ userId: r.user_id, type: 'spark_edited', sparkId });
    }
  });
}

export async function cancelSpark(deps: Deps, hostId: string, sparkId: string, now = new Date()): Promise<void> {
  await withNotifications(deps, async (c, notify) => {
    await lockHostedSpark(c, hostId, sparkId, now);
    await c.query(`UPDATE sparks SET status = 'cancelled', updated_at = now() WHERE id = $1`, [sparkId]);
    const { rows } = await c.query(
      `SELECT user_id FROM joins WHERE spark_id = $1 AND status IN ('joined','requested','waitlisted') AND user_id <> $2`,
      [sparkId, hostId],
    );
    for (const r of rows) notify({ userId: r.user_id, type: 'spark_cancelled', sparkId });
  });
}

export interface NearbyQuery {
  lat: number;
  lng: number;
  radiusM: number;
  category?: Category;
  q?: string;
  when: 'any' | 'now' | 'today' | 'weekend';
  verifiedOnly: boolean;
  hasSpots: boolean;
  sort: 'soonest' | 'nearest' | 'spots';
  limit: number;
  offset: number;
}

export interface SparkSummary {
  id: string;
  title: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: string;
  skill: string;
  audience: string;
  joinedCount: number;
  /** Display names of the first few people going, for the initials shown on cards. */
  goingNames: (string | null)[];
  /** True when the Spark has a cover picture, served at /sparks/:id/cover. */
  hasCover?: boolean;
  lat: number;
  lng: number;
  distanceM: number;
}

export type SparkDetail = Omit<SparkSummary, 'distanceM'> & {
  description: string;
  /** An opening question for the members: the host's own, or one picked for the category. */
  icebreaker?: string;
  address?: string;
  myRole?: 'host' | 'admin' | 'member' | null;
  hostId: string;
  hostName: string | null;
  status: string;
  myStatus: string | null;
  /** Set for an online Spark: a video call rather than a place. */
  format?: 'online';
  /** The video call link. Shown only to people who have joined, around the start time. */
  meetingUrl?: string;
  venueText?: string;
  exactLat?: number;
  exactLng?: number;
  members?: { userId: string; displayName: string | null; status: string; checkedIn: boolean; noShow: boolean }[];
  recurring: boolean;
  seriesActive: boolean;
  waitlistCount?: number;
  myWaitPosition?: number;
  checkedInCount?: number;
  myCheckedIn?: boolean;
  myInterested?: boolean;
};

export const SUMMARY_COLS = `
  s.id, s.title, s.category, s.area_label, s.starts_at, s.ends_at, s.capacity, s.join_mode, s.skill, s.audience,
  ST_Y(s.fuzzed_point::geometry) AS lat, ST_X(s.fuzzed_point::geometry) AS lng,
  (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined_count,
  (s.cover IS NOT NULL) AS has_cover,
  (SELECT coalesce(json_agg(x.name), '[]'::json) FROM (
     SELECT u.display_name AS name FROM joins j JOIN users u ON u.id = j.user_id
     WHERE j.spark_id = s.id AND j.status = 'joined' ORDER BY j.created_at LIMIT 3) x) AS going_names`;

/** `viewer` is the SQL placeholder (e.g. '$5') that holds the viewing user's id. */
export const notBlockedSql = (viewer: string) => `NOT EXISTS (
  SELECT 1 FROM blocks b
  WHERE (b.blocker_id = ${viewer} AND b.blocked_id = s.host_id) OR (b.blocker_id = s.host_id AND b.blocked_id = ${viewer}))`;

export function toDetailBase(r: Record<string, any>): Omit<SparkSummary, 'distanceM'> {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    areaLabel: r.area_label,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    capacity: r.capacity,
    joinMode: r.join_mode,
    skill: r.skill,
    audience: r.audience,
    joinedCount: r.joined_count,
    goingNames: Array.isArray(r.going_names) ? r.going_names : [],
    hasCover: r.has_cover === true,
    lat: r.lat,
    lng: r.lng,
  };
}

/** The filters shared by every Spark list: place, category, search, when, verified hosts and spots. */
export function nearbyWhere(q: NearbyQuery, p: (v: unknown) => string): string[] {
  const where: string[] = [
    "s.status = 'active'", 's.ends_at > now()',
    // Online Sparks have no place, so they show for everyone; in-person ones are limited to the radius.
    "(s.format = 'online' OR ST_DWithin(s.fuzzed_point, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3))",
    // Women-only Sparks are listed only for women.
    "(s.audience <> 'women_only' OR (SELECT gender FROM users WHERE id = $4) = 'woman')",
    `${notBlockedSql('$4')}`,
    // Your own Sparks are listed under "Your Sparks", not in the nearby list.
    's.host_id <> $4',
  ];
  if (q.category) where.push(`s.category = ${p(q.category)}`);
  // Free accounts see the next 24 hours; Host Pro accounts see a week ahead.
  where.push(`s.starts_at <= now() + (CASE WHEN (SELECT plan = 'pro' AND (plan_until IS NULL OR plan_until > now()) FROM users WHERE id = $4) THEN interval '7 days' ELSE interval '24 hours' END)`);
  if (q.q) {
    const term = `%${q.q.replace(/[%_]/g, (m) => '\\' + m)}%`;
    where.push(`(s.title ILIKE ${p(term)} OR s.area_label ILIKE ${p(term)} OR hu.display_name ILIKE ${p(term)})`);
  }
  // Times are judged in the viewer's own time zone.
  const tz = `(SELECT timezone FROM users WHERE id = $4)`;
  if (q.when === 'now') where.push(`s.starts_at <= now() + interval '1 hour'`);
  if (q.when === 'today') where.push(`s.starts_at < (date_trunc('day', now() AT TIME ZONE ${tz}) + interval '1 day') AT TIME ZONE ${tz}`);
  if (q.when === 'weekend') where.push(`EXTRACT(ISODOW FROM s.starts_at AT TIME ZONE ${tz}) IN (6, 7) AND s.starts_at <= now() + interval '7 days'`);
  if (q.verifiedOnly) where.push('hu.phone IS NOT NULL AND NOT hu.is_guest');
  if (q.hasSpots) where.push(`(SELECT count(*) FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') < s.capacity`);
  return where;
}

export async function listNearby(deps: Deps, viewerId: string, q: NearbyQuery): Promise<SparkSummary[]> {
  const params: unknown[] = [q.lat, q.lng, q.radiusM, viewerId];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const where = nearbyWhere(q, p);
  const order = q.sort === 'nearest' ? 'distance_m ASC, s.starts_at ASC'
    : q.sort === 'spots' ? '(s.capacity - (SELECT count(*) FROM joins j WHERE j.spark_id = s.id AND j.status = \'joined\')) DESC, s.starts_at ASC'
    // Soonest day first; within a day, Sparks in the viewer's chosen interests come first.
    : `date_trunc('day', s.starts_at) ASC, ((s.category IN (SELECT unnest(u.interests) FROM users u WHERE u.id = $4)) IS TRUE) DESC, s.starts_at ASC, distance_m ASC`;
  const { rows } = await deps.db.query(
    `SELECT ${SUMMARY_COLS},
       ST_Distance(s.fuzzed_point, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography) AS distance_m
     FROM sparks s JOIN users hu ON hu.id = s.host_id
     WHERE ${where.join(' AND ')}
     ORDER BY ${order}
     LIMIT ${p(q.limit)} OFFSET ${p(q.offset)}`,
    params,
  );
  return rows.map((r) => ({ ...toDetailBase(r), distanceM: Math.round(r.distance_m) }));
}

export type MineSummary = Omit<SparkSummary, 'distanceM'> & { myStatus: 'host' | 'joined' | 'requested' | 'waitlisted' };

/** Sparks the viewer hosts, has joined, or has asked to join; upcoming plus the last 7 days. */
export async function listMine(deps: Deps, viewerId: string): Promise<MineSummary[]> {
  const { rows } = await deps.db.query(
    `SELECT ${SUMMARY_COLS},
       CASE WHEN s.host_id = $1 THEN 'host' ELSE (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $1) END AS my_status,
       EXISTS (SELECT 1 FROM interests i WHERE i.spark_id = s.id AND i.user_id = $1) AS my_interested
     FROM sparks s
     WHERE s.status = 'active' AND s.ends_at > now() - interval '7 days'
       AND (s.host_id = $1 OR EXISTS (SELECT 1 FROM joins j WHERE j.spark_id = s.id AND j.user_id = $1 AND j.status IN ('joined','requested','waitlisted')))
     ORDER BY s.starts_at ASC
     LIMIT 100`,
    [viewerId],
  );
  return rows.map((r) => ({ ...toDetailBase(r), myStatus: r.my_status, myInterested: r.my_interested === true }));
}

export async function isAdminOf(deps: Pick<Deps, 'db'>, sparkId: string, userId: string): Promise<boolean> {
  const { rowCount } = await deps.db.query('SELECT 1 FROM spark_admins WHERE spark_id = $1 AND user_id = $2', [sparkId, userId]);
  return (rowCount ?? 0) > 0;
}

export async function getSpark(deps: Deps, viewerId: string, sparkId: string): Promise<SparkDetail> {
  const { rows } = await deps.db.query(
    `SELECT ${SUMMARY_COLS}, s.description, s.host_id, s.status, s.venue_text, s.address, s.format, s.meeting_url, s.icebreaker,
       ST_Y(s.exact_point::geometry) AS exact_lat, ST_X(s.exact_point::geometry) AS exact_lng,
       u.display_name AS host_name, s.series_id,
       (SELECT sr.status = 'active' FROM spark_series sr WHERE sr.id = s.series_id) AS series_active,
       (SELECT j.status FROM joins j WHERE j.spark_id = s.id AND j.user_id = $1) AS my_join
     FROM sparks s JOIN users u ON u.id = s.host_id
     WHERE s.id = $2 AND ${notBlockedSql('$1')}`,
    [viewerId, sparkId],
  );
  const r = rows[0];
  if (!r) throw new AppError(404, 'not_found', 'Spark not found');

  const isHost = r.host_id === viewerId;
  const detail: SparkDetail = {
    ...toDetailBase(r),
    description: r.description,
    hostId: r.host_id,
    hostName: r.host_name,
    status: r.status,
    myStatus: isHost ? 'host' : (r.my_join ?? null),
    myRole: isHost ? 'host' : (await isAdminOf(deps, sparkId, viewerId)) ? 'admin' : r.my_join === 'joined' ? 'member' : null,
    recurring: r.series_id !== null,
    seriesActive: r.series_active === true,
  };
  // The icebreaker is for the Spark's members only, so it stays out of the public view.
  if (isHost || r.my_join === 'joined') {
    detail.icebreaker = icebreakerFor(sparkId, r.category, r.icebreaker);
  }
  if (r.my_join === 'waitlisted') {
    const pos = await deps.db.query(
      `SELECT count(*)::int AS n FROM joins WHERE spark_id = $1 AND status = 'waitlisted'
         AND updated_at <= (SELECT updated_at FROM joins WHERE spark_id = $1 AND user_id = $2)`,
      [sparkId, viewerId],
    );
    detail.myWaitPosition = pos.rows[0].n;
  }
  if (r.my_join === 'joined') {
    const mine = await deps.db.query('SELECT checked_in_at IS NOT NULL AS ok FROM joins WHERE spark_id = $1 AND user_id = $2', [sparkId, viewerId]);
    detail.myCheckedIn = mine.rows[0]?.ok === true;
  }
  if (isHost) {
    const counts = await deps.db.query(
      `SELECT count(*) FILTER (WHERE status = 'waitlisted')::int AS waiting,
              count(*) FILTER (WHERE checked_in_at IS NOT NULL)::int AS checked_in
       FROM joins WHERE spark_id = $1`,
      [sparkId],
    );
    detail.waitlistCount = counts.rows[0].waiting;
    detail.checkedInCount = counts.rows[0].checked_in;
  }
  if (r.format === 'online') detail.format = 'online';
  // The meeting link is for people who have joined, and only from an hour before the start until the end.
  if ((isHost || r.my_join === 'joined') && r.meeting_url) {
    const now = Date.now();
    if (now >= new Date(r.starts_at).getTime() - HOUR_MS && now <= new Date(r.ends_at).getTime()) detail.meetingUrl = r.meeting_url;
  }
  if (isHost || r.my_join === 'joined') {
    if (r.venue_text !== null) detail.venueText = r.venue_text;
    if (r.address) detail.address = r.address;
    if (r.exact_lat !== null) {
      detail.exactLat = r.exact_lat;
      detail.exactLng = r.exact_lng;
    }
  }
  if (isHost) {
    const m = await deps.db.query(
      `SELECT j.user_id, u.display_name, j.status, j.checked_in_at, j.no_show_at FROM joins j JOIN users u ON u.id = j.user_id
       WHERE j.spark_id = $1 AND j.status IN ('joined','requested') ORDER BY j.created_at`,
      [sparkId],
    );
    detail.members = m.rows.map((x) => ({
      userId: x.user_id,
      displayName: x.display_name,
      status: x.status,
      checkedIn: x.checked_in_at !== null,
      noShow: x.no_show_at !== null,
    }));
  }
  return detail;
}
