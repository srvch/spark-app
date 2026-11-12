export interface SparkSummary {
  id: string;
  title: string;
  category: string;
  /** 'everyone' or 'verified' (verified members only). */
  audience?: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: string;
  joinedCount: number;
  lat: number;
  lng: number;
  /** Present for nearby results; absent on My Sparks. */
  distanceM?: number;
  /** Present on My Sparks only. */
  myStatus?: 'host' | 'joined' | 'requested';
}

export const CATEGORY_LABELS: Record<string, string> = {
  study: 'Study',
  fitness: 'Fitness',
  cowork: 'Co-work',
  hobby: 'Hobby',
  gaming: 'Gaming',
  volunteer: 'Volunteer',
};

export interface Place {
  /** Short name for headers and area labels, e.g. "Indiranagar". */
  name: string;
  /** Full description for result lists, e.g. "Indiranagar, Bengaluru, Karnataka, India". */
  label?: string;
  lat: number;
  lng: number;
}

/** Shown only when the user has no remembered place and location is unavailable. */
export const FALLBACK_PLACE: Place = { name: 'Bengaluru', lat: 12.9716, lng: 77.5946 };

/** "+919876543210" → "+91 ••••••3210": enough to recognise the number, not enough to read it off a screen. */
export function maskPhone(phone: string): string {
  if (!/^\+\d{11,15}$/.test(phone)) return phone;
  return `${phone.slice(0, -10)} ${'•'.repeat(6)}${phone.slice(-4)}`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export function formatStart(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  if (dayKey(d) === dayKey(now)) return `Today ${time}`;
  if (dayKey(d) === dayKey(tomorrow)) return `Tomorrow ${time}`;
  const date = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return `${date}, ${time}`;
}

// Must match JOIN_GRACE_MS in server/src/modules/joins/service.ts.
export const JOIN_GRACE_MINUTES = 15;

export function isJoinOpen(spark: { status: string; startsAt: string }, now = new Date()): boolean {
  return spark.status === 'active' && now.getTime() <= new Date(spark.startsAt).getTime() + JOIN_GRACE_MINUTES * 60_000;
}

export function isHostPanelOpen(spark: { status: string; endsAt: string }, now = new Date()): boolean {
  return spark.status === 'active' && now.getTime() < new Date(spark.endsAt).getTime();
}

export type StartTone = 'soon' | 'live' | 'muted';

export function startLabel(startsAt: string, endsAt: string, now = new Date()): { text: string; tone: StartTone } {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  const n = now.getTime();
  if (n >= start && n < end) return { text: 'Live now', tone: 'live' };
  const mins = Math.round((start - n) / 60_000);
  if (mins > 0 && mins < 60) return { text: `in ${mins} min`, tone: 'soon' };
  if (mins >= 60 && mins < 180) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return { text: r ? `in ${h} h ${r} min` : `in ${h} h`, tone: 'soon' };
  }
  return { text: formatStart(startsAt, now), tone: 'muted' };
}
