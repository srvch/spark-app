import type { IconName } from '../design/Icon/icons';

export type Category = 'study' | 'fitness' | 'cowork' | 'hobby' | 'gaming' | 'volunteer';

export const CATEGORY_ORDER: Category[] = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'];

export interface CategoryMeta {
  label: string;
  icon: IconName;
  cssVar: string;
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  study: { label: 'Study', icon: 'study', cssVar: '--cat-study' },
  fitness: { label: 'Fitness', icon: 'fitness', cssVar: '--cat-fitness' },
  cowork: { label: 'Co-work', icon: 'cowork', cssVar: '--cat-cowork' },
  hobby: { label: 'Hobby', icon: 'hobby', cssVar: '--cat-hobby' },
  gaming: { label: 'Gaming', icon: 'gaming', cssVar: '--cat-gaming' },
  volunteer: { label: 'Volunteer', icon: 'volunteer', cssVar: '--cat-volunteer' },
};

export function isCategory(v: string): v is Category {
  return (CATEGORY_ORDER as string[]).includes(v);
}

export function categoryMeta(v: string): CategoryMeta {
  return isCategory(v) ? CATEGORY_META[v] : { label: v, icon: 'compass', cssVar: '--muted' };
}

/** 3D artwork for each category (Microsoft Fluent Emoji, MIT; see public/icons3d/README.md). */
export const CATEGORY_IMAGE: Record<Category, string> = {
  study: '/icons3d/study.png',
  fitness: '/icons3d/fitness.png',
  cowork: '/icons3d/cowork.png',
  hobby: '/icons3d/hobby.png',
  gaming: '/icons3d/gaming.png',
  volunteer: '/icons3d/volunteer.png',
};
