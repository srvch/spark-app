import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, icsDate } from './calendar';

describe('calendar export', () => {
  const event = {
    id: 'abc',
    title: 'Study, plan; notes',
    start: new Date('2026-11-15T10:30:00.000Z'),
    end: new Date('2026-11-15T11:30:00.000Z'),
    location: 'Third Wave, 12th Main',
    description: 'Line one\nLine two',
  };

  it('writes UTC times in iCalendar form', () => {
    expect(icsDate(event.start)).toBe('20261115T103000Z');
  });

  it('escapes commas, semicolons and newlines in text', () => {
    expect(escapeIcsText('a,b;c\nd')).toBe('a\\,b\;c\\nd');
  });

  it('builds a complete event with CRLF line endings', () => {
    const ics = buildIcs(event, new Date('2026-11-01T00:00:00.000Z'));
    expect(ics.split('\r\n')).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Spark//EN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:abc@spark',
      'DTSTAMP:20261101T000000Z',
      'DTSTART:20261115T103000Z',
      'DTEND:20261115T113000Z',
      'SUMMARY:Study\\, plan\; notes',
      'LOCATION:Third Wave\\, 12th Main',
      'DESCRIPTION:Line one\\nLine two',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ]);
  });
});
