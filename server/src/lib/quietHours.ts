const QUIET_FROM_HOUR = 22; // 10 pm
const QUIET_TO_HOUR = 7; // until 7 am
const FALLBACK_ZONE = 'Asia/Kolkata';

/** True if `zone` is a time zone the runtime knows. */
export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Whether `now` falls in quiet hours (10 pm to 7 am) on the clock of `zone`. */
export function isQuietHour(now: Date, zone: string): boolean {
  const tz = isValidTimeZone(zone) ? zone : FALLBACK_ZONE;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: tz })
      .formatToParts(now)
      .find((p) => p.type === 'hour')?.value,
  );
  return hour >= QUIET_FROM_HOUR || hour < QUIET_TO_HOUR;
}
