export interface Reliability {
  attended: number;
  noShows: number;
}

/** Hidden until a person has at least three Sparks on record, so one missed Spark does not define them. */
export const RELIABILITY_MIN_RECORD = 3;

export function reliabilityLine(r: Reliability | undefined): string | null {
  if (!r) return null;
  const total = r.attended + r.noShows;
  if (total < RELIABILITY_MIN_RECORD) return null;
  return `Showed up to ${r.attended} of ${total} Sparks they joined`;
}
