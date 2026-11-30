/** One Spark, as the mystery picker sees it. */
export interface Candidate {
  id: string;
  category: string;
  startsAt: Date;
  spotsLeft: number;
  distanceM: number;
  hostRating: number | null;
  /** How many times this person has joined a Spark in this category before. */
  pastInCategory: number;
  /** The Spark starts on a day and part of day this person says they are usually free. */
  inFreeSlot: boolean;
}

export interface Reason {
  key: 'interest' | 'free' | 'close' | 'soon' | 'few' | 'trusted' | 'familiar';
  text: string;
}

/**
 * How well a Spark fits a person. Higher is better. Each part adds points, and the reasons are kept so the
 * reveal can say why this Spark was chosen.
 */
export function scoreSpark(c: Candidate, now: Date, interests: string[]): { score: number; reasons: Reason[] } {
  let score = 0;
  const reasons: Reason[] = [];
  if (interests.includes(c.category)) {
    score += 30;
    reasons.push({ key: 'interest', text: 'Matches something you are into' });
  }
  if (c.inFreeSlot) {
    score += 25;
    reasons.push({ key: 'free', text: 'Starts when you are usually free' });
  }
  const closeness = Math.max(0, 1 - c.distanceM / 5000);
  score += 20 * closeness;
  if (c.distanceM < 2000) reasons.push({ key: 'close', text: 'Close to you' });
  const hoursAway = (c.startsAt.getTime() - now.getTime()) / 3_600_000;
  if (hoursAway >= 3 && hoursAway <= 12) {
    score += 10;
    reasons.push({ key: 'soon', text: 'Starts soon, not too soon' });
  } else {
    score += 5;
  }
  if (c.spotsLeft > 0 && c.spotsLeft <= 3) {
    score += 5;
    reasons.push({ key: 'few', text: 'Only a few spots left' });
  }
  if (c.hostRating === null) {
    score += 3;
  } else if (c.hostRating >= 4) {
    score += 10;
    reasons.push({ key: 'trusted', text: `Hosted by someone rated ${c.hostRating.toFixed(1)} ★` });
  }
  score += Math.min(10, c.pastInCategory * 3);
  if (c.pastInCategory > 0) reasons.push({ key: 'familiar', text: 'Like a Spark you have enjoyed' });
  return { score, reasons: reasons.slice(0, 3) };
}

/** Picks one of the best few at random, so the reveal stays a surprise. */
export function pickFromTop<T extends { score: number }>(items: T[], random = Math.random): T | null {
  if (items.length === 0) return null;
  const top = [...items].sort((a, b) => b.score - a.score).slice(0, 3);
  return top[Math.floor(random() * top.length)];
}
