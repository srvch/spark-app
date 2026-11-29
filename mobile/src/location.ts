import * as Location from 'expo-location';
import { FALLBACK_LOCATION } from './config';

export type Point = { lat: number; lng: number };

/** Asks for location once. If the person says no, the default city is used so Sparks still load. */
export async function currentPoint(): Promise<{ point: Point; denied: boolean }> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return { point: FALLBACK_LOCATION, denied: true };
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { point: { lat: pos.coords.latitude, lng: pos.coords.longitude }, denied: false };
}
