import { createContext, useContext } from 'react';
import type { BrowseState } from '../sparks/useBrowseState';

export const ShellContext = createContext<BrowseState | null>(null);

export function useBrowse(): BrowseState {
  const v = useContext(ShellContext);
  if (!v) throw new Error('useBrowse must be used inside AppShell');
  return v;
}
