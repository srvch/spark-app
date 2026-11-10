import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { isInBengaluru, NEIGHBOURHOODS, type SparkSummary } from '../../format';
import { categoryMeta, type Category } from '../../lib/categories';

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
  center: LatLng;
  areaName: string;
  pickArea: (name: string) => void;
  userLocation: LatLng | null;
  locationDenied: boolean;
  outsideBengaluru: boolean;
  radiusKm: number;
  setRadiusKm: (km: number) => void;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  scope: BrowseScope;
  setScope: (s: BrowseScope) => void;
  category: Category | '';
  setCategory: (c: Category | '') => void;
  query: string;
  setQuery: (q: string) => void;
  sparks: SparkSummary[];
  visibleSparks: SparkSummary[];
  loading: boolean;
  error: string;
}

const DEFAULT_AREA = NEIGHBOURHOODS[NEIGHBOURHOODS.length - 1];

export function useBrowseState(): BrowseState {
  const [center, setCenter] = useState<LatLng>({ lat: DEFAULT_AREA.lat, lng: DEFAULT_AREA.lng });
  const [areaName, setAreaName] = useState(DEFAULT_AREA.name);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [outsideBengaluru, setOutsideBengaluru] = useState(false);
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
  const [query, setQuery] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!('geolocation' in navigator) || !navigator.geolocation) {
      setLocationDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude, longitude } = p.coords;
        if (isInBengaluru(latitude, longitude)) {
          setUserLocation({ lat: latitude, lng: longitude });
          setCenter({ lat: latitude, lng: longitude });
        } else {
          setOutsideBengaluru(true);
        }
      },
      () => setLocationDenied(true),
      { timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: String(radiusKm * 1000) });
    if (category) q.set('category', category);
    api<SparkSummary[]>(scope === 'mine' ? '/sparks/mine' : `/sparks?${q}`)
      .then((r) => {
        if (cancelled) return;
        setSparks(r);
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

  const pickArea = useCallback((name: string) => {
    const n = NEIGHBOURHOODS.find((x) => x.name === name);
    if (!n) return;
    setAreaName(n.name);
    setCenter({ lat: n.lat, lng: n.lng });
  }, []);

  const visibleSparks = useMemo(() => {
    const term = query.trim().toLowerCase();
    // Nearby filters by category on the server; My Sparks is a small list, so filter here.
    const byCategory = scope === 'mine' && category ? sparks.filter((s) => s.category === category) : sparks;
    if (!term) return byCategory;
    return byCategory.filter((s) =>
      [s.title, s.areaLabel, categoryMeta(s.category).label].some((f) => f.toLowerCase().includes(term)),
    );
  }, [sparks, query, scope, category]);

  return {
    center, areaName, pickArea, userLocation, locationDenied, outsideBengaluru,
    radiusKm, setRadiusKm, hoveredId, setHoveredId, scope, setScope, category, setCategory, query, setQuery, sparks, visibleSparks, loading, error,
  };
}
