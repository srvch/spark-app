/** Attendance badges, earned by showing up. They are shown on profiles and never bought. */
export interface BadgeStats {
  joined: number;
  hosted: number;
  checkedIn: number;
  noShows: number;
}

export interface Badge {
  key: 'first_spark' | 'regular' | 'host' | 'punctual';
  label: string;
}

export function badgesFor(s: BadgeStats): Badge[] {
  const out: Badge[] = [];
  if (s.joined + s.hosted >= 1) out.push({ key: 'first_spark', label: 'First Spark' });
  if (s.checkedIn >= 5) out.push({ key: 'regular', label: 'Regular' });
  if (s.hosted >= 3) out.push({ key: 'host', label: 'Host' });
  if (s.checkedIn >= 10 && s.noShows === 0) out.push({ key: 'punctual', label: 'Punctual' });
  return out;
}
