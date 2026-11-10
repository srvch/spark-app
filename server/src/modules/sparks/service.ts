import type { PoolClient } from 'pg';
import { tx } from '../../db';
import { AppError } from '../../errors';
import { fuzzPoint } from '../../lib/fuzz';
import type { Deps } from '../../deps';
import { withNotifications } from '../notifications/service';
import type { SparkInput } from './schema';

const MAX_ACTIVE_HOSTED = 5;
const MAX_LEAD_MS = 7 * 24 * 3_600_000;

function assertStartWindow(startsAt: Date, now: Date): void {
  if (startsAt.getTime() <= now.getTime()) throw new AppError(422, 'start_in_past', 'Start time must be in the future');
  if (startsAt.getTime() - now.getTime() > MAX_LEAD_MS) {
    throw new AppError(422, 'start_too_far', 'Start time must be within 7 days');
  }
}

// Numbers only (enforced by the parameter types); never pass strings into this helper.
const point = (lat: number, lng: number) => `ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;

export async function createSpark(deps: Deps, hostId: string, input: SparkInput, now = new Date()): Promise<string> {
  assertStartWindow(input.startsAt, now);
  const f = fuzzPoint(input.lat, input.lng);
  const endsAt = new Date(input.startsAt.getTime() + input.durationMin * 60_000);

  return tx(deps.db, async (c) => {
    await c.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [hostId]);
    const { rows: counts } = await c.query(
      `SELECT count(*)::int AS n FROM sparks WHERE host_id = $1 AND status = 'active' AND ends_at > $2`,
      [hostId, now],
    );
    if (counts[0].n >= MAX_ACTIVE_HOSTED) {
      throw new AppError(429, 'host_limit', 'You can host up to 5 active Sparks');
    }
    const { rows } = await c.query(
      `INSERT INTO sparks (host_id, title, description, category, exact_point, fuzzed_point, area_label, venue_text,
         starts_at, duration_min, ends_at, capacity, join_mode)
       VALUES ($1, $2, $3, $4, ${point(input.lat, input.lng)}, ${point(f.lat, f.lng)}, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        hostId, input.title, input.description, input.category, input.areaLabel, input.venueText,
        input.startsAt, input.durationMin, endsAt, input.capacity, input.joinMode,
      ],
    );
    await c.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [rows[0].id, hostId]);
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
    if (patch.startsAt) assertStartWindow(patch.startsAt, now);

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
      `SELECT user_id FROM joins WHERE spark_id = $1 AND status IN ('joined','requested') AND user_id <> $2`,
      [sparkId, hostId],
    );
    for (const r of rows) notify({ userId: r.user_id, type: 'spark_cancelled', sparkId });
  });
}
