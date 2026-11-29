import { useEffect, useState } from 'react';
import type { Place } from './types';

// The area Browse is searching in. Browse reads it; the Area screen sets it.
let current: Place | null = null;
const subscribers = new Set<(p: Place | null) => void>();

export function setBrowsePlace(p: Place): void {
  current = p;
  subscribers.forEach((fn) => fn(p));
}

export function useBrowsePlace(): Place | null {
  const [place, setPlace] = useState<Place | null>(current);
  useEffect(() => {
    subscribers.add(setPlace);
    return () => {
      subscribers.delete(setPlace);
    };
  }, []);
  return place;
}
