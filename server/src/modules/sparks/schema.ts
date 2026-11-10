import { z } from 'zod';

export const CATEGORIES = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'] as const;
export type Category = (typeof CATEGORIES)[number];

export const BENGALURU_BOUNDS = { minLat: 12.7, maxLat: 13.25, minLng: 77.35, maxLng: 77.85 };

export interface SparkInput {
  title: string;
  description: string;
  category: Category;
  lat: number;
  lng: number;
  areaLabel: string;
  venueText: string;
  startsAt: Date;
  durationMin: number;
  capacity: number;
  joinMode: 'instant' | 'approval';
}

const lat = z.number().min(BENGALURU_BOUNDS.minLat).max(BENGALURU_BOUNDS.maxLat);
const lng = z.number().min(BENGALURU_BOUNDS.minLng).max(BENGALURU_BOUNDS.maxLng);

export const createSparkSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  category: z.enum(CATEGORIES),
  lat,
  lng,
  areaLabel: z.string().trim().min(1).max(80),
  venueText: z.string().trim().min(1).max(200),
  startsAt: z.coerce.date(),
  durationMin: z.number().int().min(30).max(90),
  capacity: z.number().int().min(2).max(20).default(6),
  joinMode: z.enum(['instant', 'approval']),
});

export const updateSparkSchema = createSparkSchema.partial().refine(
  (v) => (v.lat === undefined) === (v.lng === undefined),
  { message: 'lat and lng must be updated together' },
);
