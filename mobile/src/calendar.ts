import { Linking, Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface CalendarEvent {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  description: string;
}

/** Escapes text for an iCalendar field: commas, semicolons, backslashes and line breaks. */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** iCalendar times are UTC, written like 20261204T150000Z. */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/** Builds a single-event .ics file that any calendar app can import. */
export function buildIcs(e: CalendarEvent, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Spark//Spark app//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:spark-${e.id}@spark`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(new Date(e.startsAt))}`,
    `DTEND:${stamp(new Date(e.endsAt))}`,
    `SUMMARY:${esc(e.title)}`,
    `LOCATION:${esc(e.location)}`,
    `DESCRIPTION:${esc(e.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** Writes the event to a file and opens the share sheet, where the person picks their calendar app. */
export async function addToCalendar(e: CalendarEvent): Promise<void> {
  const file = new File(Paths.cache, `spark-${e.id}.ics`);
  if (file.exists) file.delete();
  file.create();
  file.write(buildIcs(e));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/calendar', UTI: 'com.apple.ical.ics', dialogTitle: 'Add to calendar' });
}

/** Opens the place in the maps app. Uses the venue text, so only people who have joined can see it. */
export function openDirections(place: string): Promise<unknown> {
  const q = encodeURIComponent(place);
  return Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`);
}
