import type { Category } from '../sparks/schema';

/** Opening questions for a Spark when the host did not write one. One is picked per Spark, so they vary. */
export const ICEBREAKERS: Record<Category, string[]> = {
  study: [
    'What are you hoping to get done today?',
    'What is one topic you wish you understood better?',
    'Which study method works best for you?',
    'What is the last thing you learned that surprised you?',
  ],
  fitness: [
    'What got you moving today?',
    'What is your favourite way to warm up?',
    'What is one fitness goal you are working towards?',
    'Do you prefer mornings or evenings for training?',
  ],
  cowork: [
    'What are you working on right now?',
    'Do you work better in silence or with some background noise?',
    'What is one task you are glad to finish this week?',
    'What does your ideal focus session look like?',
  ],
  hobby: [
    'What hobby have you picked up recently?',
    'What is something you made recently that you are proud of?',
    'If you could learn any craft in a weekend, what would it be?',
    'What is a hobby you lost touch with and miss?',
  ],
  gaming: [
    'What have you been playing lately?',
    'Single player or multiplayer?',
    'What is the best game you have finished this year?',
    'Which game would you recommend to someone new to gaming?',
  ],
  volunteer: [
    'What brought you to volunteering?',
    'What is a small thing that made someone\'s day recently?',
    'What cause do you care about most?',
    'What is one skill you would love to share with others?',
  ],
};

/** A stable choice from the list for a Spark, so the same Spark always shows the same question. */
function pick(list: string[], seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

/** The icebreaker a Spark shows: the host's own question if they wrote one, otherwise one from the category list. */
export function icebreakerFor(sparkId: string, category: Category, hostWritten: string | null): string {
  return hostWritten?.trim() || pick(ICEBREAKERS[category], sparkId);
}
