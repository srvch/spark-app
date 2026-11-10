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

/**
 * Like setTheme, but reveals the new theme as a circle growing out of the toggle button (View Transitions API).
 * Falls back to an instant change where unsupported or when the user prefers reduced motion.
 */
export function setThemeWithWipe(next: Theme, origin: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<unknown> } };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || calm) {
    setTheme(next);
    return;
  }
  const x = origin.left + origin.width / 2;
  const y = origin.top + origin.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const vt = doc.startViewTransition(() => setTheme(next));
  vt.ready
    .then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(.2,.7,.2,1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {});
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
