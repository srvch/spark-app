import { describe, expect, it, vi } from 'vitest';
import { NominatimGeocoder } from '../src/lib/geocoder';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const make = (fetchFn: typeof fetch) => new NominatimGeocoder({ baseUrl: 'https://geo.example', userAgent: 'Spark/test', fetchFn });

describe('NominatimGeocoder', () => {
  it('maps search results to places and identifies itself', async () => {
    const f = vi.fn().mockResolvedValue(
      json([
        { lat: '28.6139', lon: '77.2090', name: 'New Delhi', display_name: 'New Delhi, Delhi, India' },
        { lat: '40.7128', lon: '-74.0060', name: '', display_name: 'New York, United States' },
        { lat: 'x', lon: 'y', display_name: 'broken' },
      ]),
    );
    const places = await make(f as unknown as typeof fetch).search('new');
    expect(places).toEqual([
      { name: 'New Delhi', label: 'New Delhi, Delhi, India', lat: 28.6139, lng: 77.209 },
      { name: 'New York', label: 'New York, United States', lat: 40.7128, lng: -74.006 },
    ]);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toContain('https://geo.example/search?');
    expect(String(url)).toContain('q=new');
    expect((init as RequestInit).headers).toMatchObject({ 'User-Agent': 'Spark/test' });
  });

  it('caches repeated searches', async () => {
    const f = vi.fn().mockImplementation(async () => json([{ lat: '1', lon: '2', name: 'A', display_name: 'A, B' }]));
    const g = make(f as unknown as typeof fetch);
    await g.search('Paris');
    await g.search(' paris ');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('reverse geocodes to the most local name, or null when nothing is there', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ lat: '12.97', lon: '77.64', display_name: 'Indiranagar, Bengaluru, India', address: { suburb: 'Indiranagar', city: 'Bengaluru' } }))
      .mockResolvedValueOnce(json({ error: 'Unable to geocode' }));
    const g = make(f as unknown as typeof fetch);
    expect(await g.reverse(12.97, 77.64)).toEqual({ name: 'Indiranagar', label: 'Indiranagar, Bengaluru, India', lat: 12.97, lng: 77.64 });
    expect(await g.reverse(0, 0)).toBeNull();
  });

  it('turns upstream failures into a 502 AppError', async () => {
    const down = make(vi.fn().mockResolvedValue(new Response('no', { status: 503 })) as unknown as typeof fetch);
    await expect(down.search('x1')).rejects.toMatchObject({ status: 502, code: 'geocoder_unavailable' });
    const boom = make(vi.fn().mockRejectedValue(new Error('network')) as unknown as typeof fetch);
    await expect(boom.search('x2')).rejects.toMatchObject({ status: 502, code: 'geocoder_unavailable' });
  });
});
