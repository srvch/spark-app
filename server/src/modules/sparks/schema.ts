import { z } from 'zod';

export const CATEGORIES = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface SparkInput {
  cover?: string | null;
  title: string;
  description: string;
  category: Category;
  lat: number;
  lng: number;
  areaLabel?: string;
  venueText?: string;
  format?: 'in_person' | 'online';
  meetingUrl?: string;
  address: string;
  startsAt: Date;
  durationMin: number;
  capacity: number;
  joinMode: 'instant' | 'approval';
  skill: 'any' | 'beginner' | 'intermediate';
  audience: 'everyone' | 'verified' | 'women_only';
  icebreaker?: string;
}

// Sparks can be anywhere on Earth; only reject coordinates that are not on it.
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const ACCESS_NEEDS = ['step_free', 'wheelchair', 'quiet', 'loud', 'pet_friendly', 'low_light', 'parking'] as const;

export const createSparkSchema = z.object({
  accessNeeds: z.array(z.enum(ACCESS_NEEDS)).max(ACCESS_NEEDS.length).default([]),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  category: z.enum(CATEGORIES),
  lat,
  lng,
  // Required for an in-person Spark (checked in the service). An online Spark uses its meeting link instead.
  areaLabel: z.string().trim().max(80).optional(),
  venueText: z.string().trim().max(200).optional(),
  format: z.enum(['in_person', 'online']).optional(),
  meetingUrl: z.string().trim().max(300).optional(),
  address: z.string().trim().max(200).default(''),
  // Host Pro: a cover picture, as a small JPEG or PNG data URL.
  cover: z.string().max(300_000).regex(/^data:image\/(jpeg|png);base64,/).nullable().optional(),
  startsAt: z.coerce.date(),
  durationMin: z.number().int().min(30).max(240),
  capacity: z.number().int().min(2).max(30).default(5),
  joinMode: z.enum(['instant', 'approval']),
  skill: z.enum(['any', 'beginner', 'intermediate']).default('any'),
  audience: z.enum(['everyone', 'verified', 'women_only']).default('everyone'),
  // Optional opening question shown to the Spark's members. Blank means the app picks one for the category.
  icebreaker: z.string().trim().max(140).optional(),
});

export const updateSparkSchema = createSparkSchema.partial().refine(
  (v) => (v.lat === undefined) === (v.lng === undefined),
  { message: 'lat and lng must be updated together' },
);

/** "Every week", ending after 4, 8 or 12 occurrences, or never (until the host stops it). */
export const repeatSchema = z.object({ every: z.literal('week'), times: z.union([z.literal(4), z.literal(8), z.literal(12)]).optional() });
export type Repeat = z.infer<typeof repeatSchema>;

export const createSparkRequestSchema = createSparkSchema.extend({ repeat: repeatSchema.optional() });
