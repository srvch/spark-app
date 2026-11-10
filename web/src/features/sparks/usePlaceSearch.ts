import { useCallback, useRef, useState } from 'react';
import { api } from '../../api';
import type { Place } from '../../format';

/** Place search via our API (which proxies the geocoder). Only the latest search's result is kept. */
export function usePlaceSearch() {
  const [results, setResults] = useState<Place[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);

  const search = useCallback(async (q: string) => {
    const id = ++seq.current;
    setLoading(true);
    setError('');
    try {
      const r = await api<Place[]>(`/geocode/search?q=${encodeURIComponent(q.trim())}`);
      if (id === seq.current) setResults(r);
    } catch (e) {
      if (id === seq.current) {
        setResults(null);
        setError(e instanceof Error ? e.message : 'Place search failed');
      }
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, []);

  const clear = useCallback(() => {
    seq.current++;
    setResults(null);
    setError('');
    setLoading(false);
  }, []);

  return { results, loading, error, search, clear };
}
