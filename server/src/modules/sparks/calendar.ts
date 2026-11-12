export interface IcsSpark {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  venueText?: string;
  areaLabel: string;
  cancelled: boolean;
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** RFC 5545: lines are at most 75 characters; a continuation starts with a single space. */
function fold(line: string): string {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
  return parts.join('\r\n');
}

const alarm = (minutes: number, text: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text}`, `TRIGGER:-PT${minutes}M`, 'END:VALARM'];

/** A one-event calendar file with reminders 1 hour and 15 minutes before. Members only: it includes the exact venue. */
export function buildIcs(s: IcsSpark, now = new Date()): string {
  const location = [s.venueText, s.areaLabel].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Spark//Spark meetups//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${s.id}@spark`,
    `DTSTAMP:${stamp(now.toISOString())}`,
    `DTSTART:${stamp(s.startsAt)}`,
    `DTEND:${stamp(s.endsAt)}`,
    `SUMMARY:${esc(s.title)}`,
    ...(s.description ? [`DESCRIPTION:${esc(s.description)}`] : []),
    `LOCATION:${esc(location)}`,
    ...(s.cancelled ? ['STATUS:CANCELLED'] : []),
    ...alarm(60, 'Starts in 1 hour'),
    ...alarm(15, 'Starts in 15 minutes'),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
