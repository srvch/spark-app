import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'spark-theme';
const EVENT = 'spark-theme';

export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null; // private mode / blocked storage: the choice just won't persist
  }
}

/** Applies and remembers an explicit choice; until one is made the OS preference applies. */
export function setTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* not persisted */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Restores a stored choice at startup (index.html also does this before first paint). */
export function initTheme(): void {
  const t = storedTheme();
  if (t) document.documentElement.dataset.theme = t;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** The explicitly chosen theme, or null while following the OS. */
export function useChosenTheme(): Theme | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      const v = document.documentElement.dataset.theme;
      return v === 'light' || v === 'dark' ? v : null;
    },
    () => null,
  );
}
