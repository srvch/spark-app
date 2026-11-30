// The Spark API. On a real phone, set EXPO_PUBLIC_API_URL to your computer's LAN address, e.g. http://192.168.1.20:3000/api.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api';

// The web origin, where the terms and privacy pages live (the API without its /api prefix).
export const WEB_URL = API_URL.replace(/\/api\/?$/, '');

// Used until the phone's location is known (Bengaluru, same as the web app's fallback).
export const FALLBACK_LOCATION = { lat: 12.9716, lng: 77.5946 };

export const CATEGORIES = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  study: 'Study',
  fitness: 'Fitness',
  cowork: 'Co-work',
  hobby: 'Hobby',
  gaming: 'Gaming',
  volunteer: 'Volunteer',
};
