import { useChosenTheme } from './theme';
import { useCallback, useSyncExternalStore } from 'react';

export type Breakpoint = 'phone' | 'tablet' | 'desktop';
export const BREAKPOINTS = { tablet: 720, desktop: 1100 } as const;

const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    [query],
  );
  const getSnapshot = () => (hasMatchMedia() ? window.matchMedia(query).matches : fallback);
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}

export function useBreakpoint(): Breakpoint {
  const desktop = useMediaQuery(`(min-width: ${BREAKPOINTS.desktop}px)`, true);
  const tablet = useMediaQuery(`(min-width: ${BREAKPOINTS.tablet}px)`, true);
  return desktop ? 'desktop' : tablet ? 'tablet' : 'phone';
}

/** The scheme actually showing: an explicit choice wins over the OS preference. */
export function useColorScheme(): 'light' | 'dark' {
  const os = useMediaQuery('(prefers-color-scheme: dark)') ? 'dark' : 'light';
  return useChosenTheme() ?? os;
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
