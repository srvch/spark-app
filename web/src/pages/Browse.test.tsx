import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Browse } from './Browse';
import { NEIGHBOURHOODS, type SparkSummary } from '../format';

vi.mock('../components/SparkMap', () => ({ SparkMap: () => <div data-testid="spark-map" /> }));

const mk = (id: string, title: string): SparkSummary => ({
  id, title, category: 'study', areaLabel: 'X',
  startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(),
  capacity: 6, joinMode: 'open', joinedCount: 1, lat: 12.97, lng: 77.59, distanceM: 500,
});

interface Pending { url: URL; resolve: (r: unknown) => void; reject: (e: unknown) => void }
let pending: Pending[];

function setGeo(impl: ((ok: PositionCallback, err: PositionErrorCallback) => void) | null) {
  Object.defineProperty(navigator, 'geolocation', {
    value: impl ? { getCurrentPosition: impl } : undefined,
    configurable: true,
  });
}
const pos = (lat: number, lng: number) => ({ coords: { latitude: lat, longitude: lng } }) as GeolocationPosition;
const denied: (ok: PositionCallback, err: PositionErrorCallback) => void = (_ok, err) => err({} as GeolocationPositionError);
const ok = (data: unknown) => ({ ok: true, json: async () => data });

async function respond(i: number, data: unknown) {
  await act(async () => { pending[i].resolve(ok(data)); });
}

function renderBrowse() {
  return render(<MemoryRouter><Browse /></MemoryRouter>);
}

beforeEach(() => {
  pending = [];
  vi.stubGlobal('fetch', vi.fn((input: string) => new Promise((resolve, reject) => {
    pending.push({ url: new URL(input, 'http://x'), resolve, reject });
  })));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Browse', () => {
  it('ignores a stale response that arrives after a newer one', async () => {
    setGeo((success) => success(pos(12.93, 77.62)));
    renderBrowse();
    expect(pending).toHaveLength(2);
    await respond(1, [mk('b', 'Geo Spark')]);
    expect(screen.getByText('Geo Spark')).toBeInTheDocument();
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
    await respond(0, [mk('a', 'Default Spark')]);
    expect(screen.getByText('Geo Spark')).toBeInTheDocument();
    expect(screen.queryByText('Default Spark')).not.toBeInTheDocument();
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });

  it('keeps loading until the latest request finishes', async () => {
    setGeo(denied);
    renderBrowse();
    fireEvent.click(screen.getByRole('button', { name: 'Study' }));
    await respond(0, [mk('a', 'Old')]);
    expect(screen.getByText(/Loading/)).toBeInTheDocument();
    await respond(1, [mk('b', 'New')]);
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });

  it('shows the last clicked category when responses arrive out of order', async () => {
    setGeo(denied);
    renderBrowse();
    await respond(0, []);
    fireEvent.click(screen.getByRole('button', { name: 'Study' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gaming' }));
    expect(pending).toHaveLength(3);
    expect(pending[1].url.searchParams.get('category')).toBe('study');
    expect(pending[2].url.searchParams.get('category')).toBe('gaming');
    await respond(2, [mk('g', 'Gaming night')]);
    await respond(1, [mk('s', 'Study group')]);
    expect(screen.getByText('Gaming night')).toBeInTheDocument();
    expect(screen.queryByText('Study group')).not.toBeInTheDocument();
  });

  it('has a controlled area picker that starts on the default area and can pick Indiranagar', async () => {
    setGeo(denied);
    renderBrowse();
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select.value).toBe('MG Road / Cubbon Park');
    await respond(0, []);
    fireEvent.change(select, { target: { value: 'Indiranagar' } });
    const indi = NEIGHBOURHOODS.find((n) => n.name === 'Indiranagar')!;
    expect(pending).toHaveLength(2);
    expect(pending[1].url.searchParams.get('lat')).toBe(String(indi.lat));
    expect(pending[1].url.searchParams.get('lng')).toBe(String(indi.lng));
    expect(select.value).toBe('Indiranagar');
    await respond(1, []);
  });

  it('treats a location outside Bengaluru as unusable and offers the picker', async () => {
    setGeo((success) => success(pos(28.6, 77.2)));
    renderBrowse();
    expect(screen.getByText(/You seem to be outside Bengaluru/)).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(pending.every((p) => p.url.searchParams.get('lat') !== '28.6')).toBe(true);
    expect(pending).toHaveLength(1);
    await respond(0, []);
  });

  it('shows empty and error states', async () => {
    setGeo(denied);
    renderBrowse();
    expect(screen.getByText(/Loading/)).toBeInTheDocument();
    await respond(0, []);
    expect(screen.getByText(/No Sparks nearby yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Study' }));
    await act(async () => {
      pending[1].resolve({ ok: false, status: 500, json: async () => ({ code: 'boom', message: 'Server exploded' }) });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Server exploded');
  });
});
