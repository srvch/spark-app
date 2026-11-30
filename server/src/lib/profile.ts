import type { Db } from '../db';
import { AppError } from '../errors';

/** The youngest age allowed on Spark. */
export const MIN_AGE = 18;
const OLDEST_AGE = 120;

/** Age in whole years on a given day, from a YYYY-MM-DD birthday. */
export function ageOn(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number);
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();
  let age = now.getUTCFullYear() - y;
  if (month < m || (month === m && day < d)) age--;
  return age;
}

/** Checks a birthday: a real date, not in the future, and at least MIN_AGE. Throws AppError when not. */
export function assertDateOfBirth(dob: string, now = new Date()): void {
  const parsed = Date.parse(`${dob}T00:00:00Z`);
  if (Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== dob) {
    throw new AppError(422, 'invalid_birthday', 'Enter a real date of birth');
  }
  const age = ageOn(dob, now);
  if (age > OLDEST_AGE || age < 0) throw new AppError(422, 'invalid_birthday', 'Enter a real date of birth');
  if (age < MIN_AGE) throw new AppError(422, 'too_young', `You must be ${MIN_AGE} or older to use Spark`);
}

/** A public age band, the only age other people see. */
export function ageBand(dob: string | null, now = new Date()): string | null {
  if (!dob) return null;
  const age = ageOn(dob, now);
  if (age < MIN_AGE) return null;
  if (age <= 24) return '18–24';
  if (age <= 34) return '25–34';
  if (age <= 44) return '35–44';
  return '45+';
}

/** Whether a profile has what Spark needs: a birthday of an adult, accepted terms, and a photo. */
export function profileComplete(u: { dob: string | null; termsAccepted: boolean; hasPhoto: boolean }, now = new Date()): boolean {
  return Boolean(u.dob && ageOn(u.dob, now) >= MIN_AGE && u.termsAccepted && u.hasPhoto);
}

/** Joining or hosting needs a complete profile. Throws a clear AppError for the first thing missing. */
export async function assertCanTakePart(db: Pick<Db, 'query'>, userId: string, now = new Date()): Promise<void> {
  const { rows } = await db.query(
    `SELECT to_char(date_of_birth, 'YYYY-MM-DD') AS dob, terms_accepted_at IS NOT NULL AS terms, avatar IS NOT NULL AS photo
     FROM users WHERE id = $1`,
    [userId],
  );
  const u = rows[0];
  if (!u?.dob) throw new AppError(403, 'profile_incomplete', 'Add your birthday to continue');
  if (ageOn(u.dob, now) < MIN_AGE) throw new AppError(403, 'too_young', `You must be ${MIN_AGE} or older to use Spark`);
  if (!u.terms) throw new AppError(403, 'terms_required', 'Accept the terms to continue');
  if (!u.photo) throw new AppError(422, 'photo_required', 'Add a profile photo before you join or host a Spark');
}
