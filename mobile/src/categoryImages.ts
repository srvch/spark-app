import type { ImageSourcePropType } from 'react-native';
import type { Category } from './config';

// Illustrations shared with the web app (Fluent Emoji, MIT).
export const CATEGORY_IMAGE: Record<Category, ImageSourcePropType> = {
  study: require('../assets/categories/study.png'),
  fitness: require('../assets/categories/fitness.png'),
  cowork: require('../assets/categories/cowork.png'),
  hobby: require('../assets/categories/hobby.png'),
  gaming: require('../assets/categories/gaming.png'),
  volunteer: require('../assets/categories/volunteer.png'),
};
