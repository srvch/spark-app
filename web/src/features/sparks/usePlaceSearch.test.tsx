import { act, renderHook, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { usePlaceSearch } from './usePlaceSearch';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const place = (name: string) => ({ name, label: `${name}, Earth`, lat: 1, lng: 2 });
function deferred() {
  let resolve!: (v: unknown) => void;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}
afterEach(() => vi.unstubAllGlobals());

describe('usePlaceSearch', () => {
  it('searches via the API and exposes results', async () => {
    const f = vi.fn().mockResolvedValue(json([place('Paris')]));
    vi.stubGlobal('fetch', f);
    const { result } = renderHook(() => usePlaceSearch());
    await act(async () => result.current.search(' paris '));
    expect(String(f.mock.calls[0][0])).toContain('/api/geocode/search?q=paris');
    expect(result.current.results).toEqual([place('Paris')]);
    expect(result.current.loading).toBe(false);
  });

  it('keeps only the latest search when responses arrive out of order', async () => {
    const a = deferred();
    const b = deferred();
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise));
    const { result } = renderHook(() => usePlaceSearch());
    act(() => void result.current.search('par'));
    act(() => void result.current.search('paris'));
    await act(async () => b.resolve(json([place('Paris')])));
    await act(async () => a.resolve(json([place('Parma')])));
    expect(result.current.results).toEqual([place('Paris')]);
  });

  it('reports failures and can be cleared', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ code: 'geocoder_unavailable', message: 'Place search is unavailable right now' }, 502)));
    const { result } = renderHook(() => usePlaceSearch());
    await act(async () => result.current.search('paris'));
    await waitFor(() => expect(result.current.error).toBe('Place search is unavailable right now'));
    expect(result.current.results).toBeNull();
    act(() => result.current.clear());
    expect(result.current.error).toBe('');
  });
});
