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

export function useColorScheme(): 'light' | 'dark' {
  return useMediaQuery('(prefers-color-scheme: dark)') ? 'dark' : 'light';
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
