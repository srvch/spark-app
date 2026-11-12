import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { FALLBACK_PLACE, type Place, type SparkSummary } from '../../format';
import { categoryMeta, type Category } from '../../lib/categories';
import { matchesWhen, type WhenFilter } from '../../lib/whenFilter';

export interface LatLng {
  lat: number;
  lng: number;
}

export const RADIUS_OPTIONS_KM = [1, 3, 5, 10, 25] as const;
const DEFAULT_RADIUS_KM = 10; // few Sparks exist per area early on, so start wide
const RADIUS_KEY = 'spark-radius';

function storedRadius(): number {
  try {
    const n = Number(localStorage.getItem(RADIUS_KEY));
    return (RADIUS_OPTIONS_KM as readonly number[]).includes(n) ? n : DEFAULT_RADIUS_KM;
  } catch {
    return DEFAULT_RADIUS_KM;
  }
}

export type BrowseScope = 'nearby' | 'mine';

export interface BrowseState {
  /** The coordinates being browsed (the place's). */
  center: LatLng;
  /** The place being browsed: the user's location, a place they searched for, or the fallback. */
  place: Place;
  /** Browse somewhere else; remembered across visits. */
  setPlace: (p: Place) => void;
  /** Return to the user's own location (asks for it again if needed). */
  centreOnMe: () => void;
  userLocation: LatLng | null;
  locationDenied: boolean;
  radiusKm: number;
  setRadiusKm: (km: number) => void;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  scope: BrowseScope;
  setScope: (s: BrowseScope) => void;
  category: Category | '';
  setCategory: (c: Category | '') => void;
  /** When the Sparks start. Kept for the visit only. */
  when: WhenFilter;
  setWhen: (w: WhenFilter) => void;
  /** Only Sparks that are open to verified members. */
  verifiedOnly: boolean;
  setVerifiedOnly: (v: boolean) => void;
  query: string;
  setQuery: (q: string) => void;
  sparks: SparkSummary[];
  visibleSparks: SparkSummary[];
  loading: boolean;
  error: string;
}

const PLACE_KEY = 'spark-place';

function storedPlace(): Place | null {
  try {
    const v = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null');
    if (v && typeof v.name === 'string' && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180) {
      return { name: v.name, label: typeof v.label === 'string' ? v.label : undefined, lat: v.lat, lng: v.lng };
    }
  } catch {
    /* corrupt or unavailable storage: fall through */
  }
  return null;
}

function rememberPlace(p: Place | null): void {
  try {
    if (p) localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    else localStorage.removeItem(PLACE_KEY);
  } catch {
    /* not persisted */
  }
}

export function useBrowseState(): BrowseState {
  const [initialStored] = useState(storedPlace);
  const [place, setPlaceState] = useState<Place>(initialStored ?? FALLBACK_PLACE);
  const center = useMemo(() => ({ lat: place.lat, lng: place.lng }), [place.lat, place.lng]);
  /** GPS coordinates whose name we are still fetching (the place shows "Your location" meanwhile). */
  const [naming, setNaming] = useState<LatLng | null>(null);
  const picked = useRef(false);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [radiusKm, setRadiusKmState] = useState(storedRadius);
  const setRadiusKm = useCallback((km: number) => {
    setRadiusKmState(km);
    try {
      localStorage.setItem(RADIUS_KEY, String(km));
    } catch {
      /* not persisted */
    }
  }, []);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [scope, setScope] = useState<BrowseScope>('nearby');
  const [category, setCategory] = useState<Category | ''>('');
  const [when, setWhen] = useState<WhenFilter>('any');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const goToGps = useCallback((loc: LatLng) => {
    rememberPlace(null);
    setPlaceState({ name: 'Your location', lat: loc.lat, lng: loc.lng });
    setNaming(loc);
  }, []);

  /** `recentre`: 'auto' follows the GPS only if the user has not chosen a place; 'force' always does. */
  const locate = useCallback(
    (recentre: 'auto' | 'force') => {
      if (!('geolocation' in navigator) || !navigator.geolocation) {
        setLocationDenied(true);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const loc = { lat: p.coords.latitude, lng: p.coords.longitude };
          setUserLocation(loc);
          setLocationDenied(false);
          if (recentre === 'force' || !picked.current) goToGps(loc);
        },
        () => setLocationDenied(true),
        { timeout: 8000 },
      );
    },
    [goToGps],
  );

  useEffect(() => {
    // A remembered place is the user's explicit choice; GPS then only provides the "me" marker.
    if (initialStored) picked.current = true;
    locate('auto');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: String(radiusKm * 1000) });
    if (category) q.set('category', category);
    api<SparkSummary[]>(scope === 'mine' ? '/sparks/mine' : `/sparks?${q}`)
      .then((r) => {
        if (cancelled) return;
        setSparks(Array.isArray(r) ? r : []);
        setError('');
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load Sparks');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [center, scope, scope === 'mine' ? '' : category, scope === 'mine' ? 0 : radiusKm]);

  // Name the GPS position ("Your location" → "Indiranagar"). Declared after the Sparks fetch so it never delays it.
  useEffect(() => {
    if (!naming) return;
    let cancelled = false;
    api<Place | null>(`/geocode/reverse?lat=${naming.lat}&lng=${naming.lng}`)
      .then((r) => {
        if (cancelled || !r) return;
        setPlaceState((p) => (p.lat === naming.lat && p.lng === naming.lng ? { ...p, name: r.name, label: r.label } : p));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [naming]);

  const setPlace = useCallback((p: Place) => {
    picked.current = true;
    setNaming(null);
    setPlaceState(p);
    rememberPlace(p);
  }, []);

  const centreOnMe = useCallback(() => {
    if (userLocation) {
      picked.current = false;
      goToGps(userLocation);
    } else {
      locate('force');
    }
  }, [userLocation, goToGps, locate]);

  const visibleSparks = useMemo(() => {
    const term = query.trim().toLowerCase();
    // Nearby filters by category on the server; My Sparks is a small list, so filter here.
    const byCategory = scope === 'mine' && category ? sparks.filter((s) => s.category === category) : sparks;
    const now = new Date();
    const byWhen = byCategory.filter((s) => matchesWhen(s, when, now) && (!verifiedOnly || s.audience === 'verified'));
    if (!term) return byWhen;
    return byWhen.filter((s) =>
      [s.title, s.areaLabel, categoryMeta(s.category).label].some((f) => f.toLowerCase().includes(term)),
    );
  }, [sparks, query, scope, category, when, verifiedOnly]);

  return {
    center, place, setPlace, centreOnMe, userLocation, locationDenied,
    radiusKm, setRadiusKm, hoveredId, setHoveredId, scope, setScope, category, setCategory, when, setWhen, verifiedOnly, setVerifiedOnly, query, setQuery, sparks, visibleSparks, loading, error,
  };
}
