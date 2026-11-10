import { AppError } from '../errors';

export interface Place {
  /** Short, human name for chips and area labels, e.g. "Indiranagar". */
  name: string;
  /** Full description for result lists. */
  label: string;
  lat: number;
  lng: number;
}

export interface Geocoder {
  search(q: string): Promise<Place[]>;
  reverse(lat: number, lng: number): Promise<Place | null>;
}

export interface NominatimOptions {
  baseUrl?: string;
  /** Nominatim's usage policy requires an identifying User-Agent (set GEOCODER_USER_AGENT with a contact). */
  userAgent?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const CACHE_MAX = 500;
const CACHE_TTL_MS = 10 * 60_000;

const unavailable = () => new AppError(502, 'geocoder_unavailable', 'Place search is unavailable right now');

/** OpenStreetMap Nominatim (or any API-compatible server). Cached in memory; swap via GEOCODER_URL. */
export class NominatimGeocoder implements Geocoder {
  private baseUrl: string;
  private headers: Record<string, string>;
  private fetchFn: typeof fetch;
  private timeoutMs: number;
  private cache = new Map<string, { at: number; value: unknown }>();

  constructor(o: NominatimOptions = {}) {
    this.baseUrl = (o.baseUrl ?? 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
    this.headers = { 'User-Agent': o.userAgent ?? 'Spark/1.0', Accept: 'application/json', 'Accept-Language': 'en' };
    this.fetchFn = o.fetchFn ?? fetch;
    this.timeoutMs = o.timeoutMs ?? 5000;
  }

  private async get(path: string, params: Record<string, string>): Promise<any> {
    const url = `${this.baseUrl}${path}?${new URLSearchParams({ format: 'jsonv2', ...params })}`;
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
    let res: Response;
    try {
      res = await this.fetchFn(url, { headers: this.headers, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch {
      throw unavailable();
    }
    if (!res.ok) throw unavailable();
    const value = await res.json().catch(() => {
      throw unavailable();
    });
    if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(url, { at: Date.now(), value });
    return value;
  }

  async search(q: string): Promise<Place[]> {
    const rows = await this.get('/search', { q: q.trim().toLowerCase(), limit: '6', addressdetails: '0' });
    if (!Array.isArray(rows)) return [];
    const out: Place[] = [];
    for (const r of rows) {
      const lat = Number(r.lat);
      const lng = Number(r.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || typeof r.display_name !== 'string') continue;
      out.push({ name: (r.name || r.display_name.split(',')[0]).trim(), label: r.display_name, lat, lng });
    }
    return out;
  }

  async reverse(lat: number, lng: number): Promise<Place | null> {
    const r = await this.get('/reverse', { lat: lat.toFixed(4), lon: lng.toFixed(4), zoom: '14', addressdetails: '1' });
    if (!r || r.error || typeof r.display_name !== 'string') return null;
    const a = r.address ?? {};
    const name = a.suburb || a.neighbourhood || a.city_district || a.city || a.town || a.village || a.county || r.name || r.display_name.split(',')[0];
    return { name: String(name).trim(), label: r.display_name, lat: Number(r.lat) || lat, lng: Number(r.lon) || lng };
  }
}

/** Deterministic stand-in for tests. */
export class StaticGeocoder implements Geocoder {
  async search(q: string): Promise<Place[]> {
    return [{ name: q, label: `${q} (test)`, lat: 1, lng: 2 }];
  }
  async reverse(lat: number, lng: number): Promise<Place | null> {
    return { name: 'Somewhere', label: 'Somewhere (test)', lat, lng };
  }
}
