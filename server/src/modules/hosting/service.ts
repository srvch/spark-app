import type { Deps } from '../../deps';

export interface HostedSpark {
  id: string;
  title: string;
  startsAt: string;
  capacity: number;
  joinMode: string;
  joined: number;
  requested: number;
  waiting: number;
  checkedIn: number;
}

export interface HostingSeries {
  id: string;
  title: string;
  active: boolean;
  remaining: number | null;
  /** Past occurrences, newest first, with how many joined and checked in. */
  occurrences: { id: string; startsAt: string; joined: number; checkedIn: number }[];
}

export interface HostingDashboard {
  upcoming: HostedSpark[];
  series: HostingSeries[];
}

const MAX_UPCOMING = 50;
const MAX_SERIES = 10;
const MAX_OCCURRENCES = 10;

/** What a host sees on their dashboard: upcoming Sparks with requests, waitlist and check-ins, and each series' history. */
export async function getHostingDashboard(deps: Deps, hostId: string, now = new Date()): Promise<HostingDashboard> {
  const up = await deps.db.query(
    `SELECT s.id, s.title, s.starts_at, s.capacity, s.join_mode,
       (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined,
       (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'requested') AS requested,
       (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'waitlisted') AS waiting,
       (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.checked_in_at IS NOT NULL) AS checked_in
     FROM sparks s
     WHERE s.host_id = $1 AND s.status = 'active' AND s.ends_at > $2
     ORDER BY s.starts_at ASC LIMIT $3`,
    [hostId, now, MAX_UPCOMING],
  );

  const series = await deps.db.query(
    `SELECT id, title, status, remaining FROM spark_series WHERE host_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [hostId, MAX_SERIES],
  );
  const ids: string[] = series.rows.map((r) => r.id);
  const past = ids.length
    ? await deps.db.query(
        `SELECT s.id, s.series_id, s.starts_at,
           (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined,
           (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.checked_in_at IS NOT NULL) AS checked_in
         FROM sparks s
         WHERE s.series_id = ANY($1::uuid[]) AND s.status = 'active' AND s.ends_at <= $2
         ORDER BY s.starts_at DESC`,
        [ids, now],
      )
    : { rows: [] as Record<string, any>[] };

  return {
    upcoming: up.rows.map((r) => ({
      id: r.id,
      title: r.title,
      startsAt: new Date(r.starts_at).toISOString(),
      capacity: r.capacity,
      joinMode: r.join_mode,
      joined: r.joined,
      requested: r.requested,
      waiting: r.waiting,
      checkedIn: r.checked_in,
    })),
    series: series.rows.map((s) => ({
      id: s.id,
      title: s.title,
      active: s.status === 'active',
      remaining: s.remaining,
      occurrences: past.rows
        .filter((p) => p.series_id === s.id)
        .slice(0, MAX_OCCURRENCES)
        .map((p) => ({ id: p.id, startsAt: new Date(p.starts_at).toISOString(), joined: p.joined, checkedIn: p.checked_in })),
    })),
  };
}
