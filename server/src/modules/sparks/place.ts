import { AppError } from '../../errors';

/** Video call hosts an online Spark may link to. Anything else is refused, so random links can't be posted. */
export const MEETING_HOSTS = ['meet.google.com', 'zoom.us', 'teams.microsoft.com', 'teams.live.com'];

export function meetingUrlOk(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError(422, 'meeting_link_invalid', 'Paste a Google Meet, Zoom or Microsoft Teams link');
  }
  const host = url.hostname.toLowerCase();
  const allowed = url.protocol === 'https:' && !url.username && MEETING_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  if (!allowed) throw new AppError(422, 'meeting_link_invalid', 'Paste a Google Meet, Zoom or Microsoft Teams link');
  return url.toString();
}

export interface PlaceInput {
  format?: 'in_person' | 'online';
  areaLabel?: string;
  venueText?: string;
  meetingUrl?: string;
}

/**
 * Where a Spark happens. An in-person Spark needs an area and a venue. An online Spark needs a meeting link,
 * and shows "Online" as its area, so every list reads the same way.
 */
export function placeFor(input: PlaceInput): { format: 'in_person' | 'online'; areaLabel: string; venueText: string | null; meetingUrl: string | null } {
  if (input.format === 'online') {
    return { format: 'online', areaLabel: 'Online', venueText: null, meetingUrl: meetingUrlOk(input.meetingUrl ?? '') };
  }
  const area = input.areaLabel?.trim() ?? '';
  const venue = input.venueText?.trim() ?? '';
  if (area.length === 0) throw new AppError(422, 'area_required', 'Add the area');
  if (venue.length < 2) throw new AppError(422, 'venue_required', 'Exact venue needs at least 2 characters');
  return { format: 'in_person', areaLabel: area, venueText: venue, meetingUrl: null };
}
