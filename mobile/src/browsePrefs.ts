import * as SecureStore from 'expo-secure-store';

// Browse remembers the filters you chose and your last few searches, on this device only.
const FILTERS_KEY = 'browse_filters';
const SEARCHES_KEY = 'browse_searches';
const MAX_SEARCHES = 5;

export async function loadFilters<T>(fallback: T): Promise<T> {
  try {
    const raw = await SecureStore.getItemAsync(FILTERS_KEY);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function saveFilters(value: unknown): Promise<void> {
  try {
    await SecureStore.setItemAsync(FILTERS_KEY, JSON.stringify(value));
  } catch {
    // Remembering filters is optional.
  }
}

export async function loadSearches(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(SEARCHES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export async function addSearch(q: string): Promise<string[]> {
  const list = (await loadSearches()).filter((x) => x.toLowerCase() !== q.toLowerCase());
  const next = [q, ...list].slice(0, MAX_SEARCHES);
  try {
    await SecureStore.setItemAsync(SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Keep working without history.
  }
  return next;
}

export async function clearSearches(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SEARCHES_KEY);
  } catch {
    // Nothing to clear.
  }
}
