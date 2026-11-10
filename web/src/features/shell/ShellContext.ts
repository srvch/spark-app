import { createContext, useContext } from 'react';
import type { BrowseState } from '../sparks/useBrowseState';

export const ShellContext = createContext<BrowseState | null>(null);

export function useBrowse(): BrowseState {
  const v = useContext(ShellContext);
  if (!v) throw new Error('useBrowse must be used inside AppShell');
  return v;
}

/** For screens that can also render outside the shell (e.g. in tests); null when there is no shell. */
export function useBrowseOptional(): BrowseState | null {
  return useContext(ShellContext);
}
