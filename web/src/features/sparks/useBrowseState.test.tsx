import { act, renderHook, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';
import { useBrowseState } from './useBrowseState';

const spark = (id: string, title = id, category = 'study'): SparkSummary => ({
  id, title, category, areaLabel: 'Indiranagar', startsAt: '2026-11-10T12:00:00Z', endsAt: '2026-11-10T13:00:00Z',
  capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.6, distanceM: 100,
});

function deferred() {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stubGeolocation(impl?: (ok: PositionCallback, err: PositionErrorCallback) => void) {
  Object.defineProperty(navigator, 'geolocation', {
    value: impl ? { getCurrentPosition: impl } : undefined,
    configurable: true,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('useBrowseState', () => {
  it('loads Sparks around the fallback place when location is denied', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json([spark('a')]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation((_ok, err) => err({ code: 1, message: 'denied' } as GeolocationPositionError));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(1));
    expect(result.current.place.name).toBe('Bengaluru');
    expect(result.current.locationDenied).toBe(true);
    expect(String(fetchFn.mock.calls[0][0])).toContain('/api/sparks?lat=12.9716');
  });

  it('ignores a stale default-centre response that arrives after the geolocation response', async () => {
    const first = deferred();
    const second = deferred();
    const fetchFn = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValue(json(null)); // 3rd call: reverse-geocoding the GPS fix
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation((ok) => ok({ coords: { latitude: 12.9352, longitude: 77.6245 } } as GeolocationPosition));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(fetchFn.mock.calls.length).toBeGreaterThanOrEqual(2));
    await act(async () => second.resolve(json([spark('near-me')])));
    await waitFor(() => expect(result.current.sparks.map((s) => s.id)).toEqual(['near-me']));
    await act(async () => first.resolve(json([spark('old-centre')])));
    expect(result.current.sparks.map((s) => s.id)).toEqual(['near-me']);
    expect(result.current.loading).toBe(false);
    expect(result.current.userLocation).toEqual({ lat: 12.9352, lng: 77.6245 });
  });

  describe('place', () => {
    beforeEach(() => localStorage.clear());
    const route = (over: Record<string, unknown> = {}) =>
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u.includes('/geocode/reverse')) return json(over.reverse ?? { name: 'Westminster', label: 'Westminster, London, UK', lat: 51.5074, lng: -0.1278 });
        return json([]);
      });

    it('centres on the user location anywhere in the world, then names it by reverse geocoding', async () => {
      const fetchFn = route();
      vi.stubGlobal('fetch', fetchFn);
      stubGeolocation((ok) => ok({ coords: { latitude: 51.5074, longitude: -0.1278 } } as GeolocationPosition));
      const { result } = renderHook(() => useBrowseState());
      await waitFor(() => expect(result.current.place.name).toBe('Westminster'));
      expect(result.current.center).toEqual({ lat: 51.5074, lng: -0.1278 });
      expect(result.current.userLocation).toEqual({ lat: 51.5074, lng: -0.1278 });
      expect(fetchFn.mock.calls.some(([u]) => String(u).includes('/api/sparks?lat=51.5074'))).toBe(true);
    });

    it('moves to a picked place and remembers it', async () => {
      const fetchFn = route();
      vi.stubGlobal('fetch', fetchFn);
      stubGeolocation();
      const { result } = renderHook(() => useBrowseState());
      await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
      act(() => result.current.setPlace({ name: 'Paris', lat: 48.8566, lng: 2.3522 }));
      expect(result.current.place.name).toBe('Paris');
      await waitFor(() => expect(fetchFn.mock.calls.some(([u]) => String(u).includes('lat=48.8566'))).toBe(true));
      expect(JSON.parse(localStorage.getItem('spark-place')!)).toMatchObject({ name: 'Paris', lat: 48.8566 });
    });

    it('prefers a remembered place over the GPS position but still reports the user location', async () => {
      localStorage.setItem('spark-place', JSON.stringify({ name: 'Paris', lat: 48.8566, lng: 2.3522 }));
      vi.stubGlobal('fetch', route());
      stubGeolocation((ok) => ok({ coords: { latitude: 51.5074, longitude: -0.1278 } } as GeolocationPosition));
      const { result } = renderHook(() => useBrowseState());
      await waitFor(() => expect(result.current.userLocation).toEqual({ lat: 51.5074, lng: -0.1278 }));
      expect(result.current.place.name).toBe('Paris');
    });

    it('centreOnMe forgets the remembered place and returns to the user', async () => {
      localStorage.setItem('spark-place', JSON.stringify({ name: 'Paris', lat: 48.8566, lng: 2.3522 }));
      vi.stubGlobal('fetch', route());
      stubGeolocation((ok) => ok({ coords: { latitude: 51.5074, longitude: -0.1278 } } as GeolocationPosition));
      const { result } = renderHook(() => useBrowseState());
      await waitFor(() => expect(result.current.userLocation).not.toBeNull());
      act(() => result.current.centreOnMe());
      await waitFor(() => expect(result.current.place.name).toBe('Westminster'));
      expect(localStorage.getItem('spark-place')).toBeNull();
    });

    it('ignores a corrupt remembered place', async () => {
      localStorage.setItem('spark-place', '{"name":5}');
      vi.stubGlobal('fetch', route());
      stubGeolocation();
      const { result } = renderHook(() => useBrowseState());
      expect(result.current.place.name).toBe('Bengaluru');
    });
  });

  it('uses only the latest category response when categories change quickly', async () => {
    const initial = deferred();
    const study = deferred();
    const gaming = deferred();
    const fetchFn = vi.fn().mockReturnValueOnce(initial.promise).mockReturnValueOnce(study.promise).mockReturnValueOnce(gaming.promise);
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation();
    const { result } = renderHook(() => useBrowseState());
    await act(async () => initial.resolve(json([])));
    act(() => result.current.setCategory('study'));
    act(() => result.current.setCategory('gaming'));
    await act(async () => gaming.resolve(json([spark('g', 'Chess', 'gaming')])));
    await act(async () => study.resolve(json([spark('s', 'Study jam')])));
    expect(result.current.sparks.map((s) => s.id)).toEqual(['g']);
    expect(String(fetchFn.mock.calls[2][0])).toContain('category=gaming');
  });

  it('surfaces load errors and filters visible Sparks by the search query', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json([spark('a', 'Morning yoga', 'fitness'), spark('b', 'DSA jam', 'cowork')]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation();
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(2));
    act(() => result.current.setQuery('yoga'));
    expect(result.current.visibleSparks.map((s) => s.id)).toEqual(['a']);
    act(() => result.current.setQuery('co-work'));
    expect(result.current.visibleSparks.map((s) => s.id)).toEqual(['b']);
    act(() => result.current.setQuery('indira'));
    expect(result.current.visibleSparks).toHaveLength(2);

    fetchFn.mockResolvedValueOnce(json({ code: 'internal', message: 'Boom' }, 500));
    act(() => result.current.setCategory('study'));
    await waitFor(() => expect(result.current.error).toBe('Boom'));
  });

  it('switches to My Sparks, fetching /sparks/mine and filtering by category client-side', async () => {
    const mine = [
      { ...spark('m1', 'Mine', 'study'), myStatus: 'host' },
      { ...spark('m2', 'Other', 'fitness'), myStatus: 'joined' },
    ];
    const fetchFn = vi.fn().mockImplementation(async (url: string) => (String(url).includes('/sparks/mine') ? json(mine) : json([spark('a')])));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation(undefined);
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(1));
    act(() => result.current.setScope('mine'));
    await waitFor(() => expect(result.current.sparks.map((x) => x.id)).toEqual(['m1', 'm2']));
    expect(fetchFn.mock.calls.some(([u]) => String(u).endsWith('/api/sparks/mine'))).toBe(true);
    act(() => result.current.setCategory('fitness'));
    expect(result.current.visibleSparks.map((x) => x.id)).toEqual(['m2']);
  });

  describe('radius', () => {
    beforeEach(() => localStorage.clear());

    it('defaults to 10 km, refetches with the new radius, and remembers it', async () => {
      const fetchFn = vi.fn().mockResolvedValue(json([spark('a')]));
      vi.stubGlobal('fetch', fetchFn);
      stubGeolocation(undefined);
      const { result } = renderHook(() => useBrowseState());
      await waitFor(() => expect(result.current.sparks).toHaveLength(1));
      expect(result.current.radiusKm).toBe(10);
      expect(String(fetchFn.mock.calls[0][0])).toContain('radiusM=10000');
      act(() => result.current.setRadiusKm(1));
      await waitFor(() => expect(fetchFn.mock.calls.some(([u]) => String(u).includes('radiusM=1000'))).toBe(true));
      expect(localStorage.getItem('spark-radius')).toBe('1');
    });

    it('restores a stored radius and ignores junk', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([])));
      stubGeolocation(undefined);
      localStorage.setItem('spark-radius', '3');
      expect(renderHook(() => useBrowseState()).result.current.radiusKm).toBe(3);
      localStorage.setItem('spark-radius', '7');
      expect(renderHook(() => useBrowseState()).result.current.radiusKm).toBe(10);
    });
  });

  it('narrows the list by when: Sparks that already ended drop out of Now, and come back on Any time', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([spark('old')]))); // ended in 2026-11-10, well before today
    stubGeolocation((_ok, err) => err({ code: 1, message: 'denied' } as GeolocationPositionError));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(1));
    expect(result.current.when).toBe('any');
    expect(result.current.visibleSparks).toHaveLength(1);
    act(() => result.current.setWhen('now'));
    expect(result.current.visibleSparks).toHaveLength(0);
    act(() => result.current.setWhen('any'));
    expect(result.current.visibleSparks).toHaveLength(1);
  });
});
