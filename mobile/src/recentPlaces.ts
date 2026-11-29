import * as SecureStore from 'expo-secure-store';
import type { Place } from './types';

// Saved on the device with the same secure store as the login token, so no native rebuild is needed.
const KEY = 'recent_places';
const MAX = 5;

export async function loadRecent(): Promise<Place[]> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as Place[]) : [];
  } catch {
    return [];
  }
}

/** Puts a place at the top of the list, drops the older copy, and keeps the last few. */
export async function addRecent(p: Place): Promise<void> {
  try {
    const list = await loadRecent();
    const next = [p, ...list.filter((x) => x.label !== p.label)].slice(0, MAX);
    await SecureStore.setItemAsync(KEY, JSON.stringify(next));
  } catch {
    // Saving history is optional; the choice itself still works.
  }
}

export async function clearRecent(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Nothing to clear.
  }
}
