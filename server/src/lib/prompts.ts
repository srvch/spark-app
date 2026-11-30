/** The fixed questions a profile can answer. Keys are stored; labels are shown. */
export const PROMPT_KEYS = ['meet_spot', 'good_at', 'favourite_spark', 'always_bring'] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];

export const PROMPT_LABELS: Record<PromptKey, string> = {
  meet_spot: 'The best place to meet in my area is',
  good_at: 'Something I am good at',
  favourite_spark: 'The kind of Spark I love',
  always_bring: 'I always bring',
};
