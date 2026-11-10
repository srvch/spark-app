import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';

const mapApi = vi.hoisted(() => ({
  flyTo: vi.fn(),
  setView: vi.fn(),
  getZoom: () => 13,
  getSize: () => ({ x: 1200, y: 900 }),
  zoomIn: vi.fn(),
  zoomOut: vi.fn(),
  fitBounds: vi.fn(),
  // 1 degree = 10 000 px, so test Sparks 0.01° apart are 100 px apart (never clustered) and 0.0001° apart always are.
  // Plain-array stand-ins for Leaflet's Point maths, enough for shifting the centre by a pixel offset.
  project: ([lat, lng]: [number, number]) => ({ x: lng * 10_000, y: lat * 10_000, subtract([dx, dy]: [number, number]) { return { x: this.x - dx, y: this.y - dy }; } }),
  unproject: (p: { x: number; y: number }) => [p.y / 10_000, p.x / 10_000],
  latLngToContainerPoint: ([lat, lng]: [number, number]) => ({ x: lng * 10_000, y: lat * 10_000 }),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="leaflet">{children}</div>,
  TileLayer: (p: { url: string }) => <div data-testid="tiles" data-url={p.url} />,
  AttributionControl: () => <div data-testid="attribution" />,
  Marker: (p: { position: [number, number]; eventHandlers?: { click?: () => void } }) => (
    <button data-testid="marker" data-lat={p.position[0]} onClick={p.eventHandlers?.click}>
      pin
    </button>
  ),
  Circle: (p: { radius: number }) => <div data-testid="circle" data-radius={p.radius} />,
  useMap: () => mapApi,
  useMapEvents: () => null,
}));

import { MapCanvas } from './MapCanvas';

const spark = (id: string, lat: number): SparkSummary => ({
  id, title: id, category: 'study', areaLabel: 'X', startsAt: '2026-11-10T12:00:00Z', endsAt: '2026-11-10T13:00:00Z',
  capacity: 6, joinMode: 'instant', joinedCount: 1, lat, lng: 77.6, distanceM: 100,
});

describe('MapCanvas', () => {
  it('renders a pin per Spark at its fuzzed coordinates; a pin opens a preview, and View details selects', async () => {
    const onSelect = vi.fn();
    render(<MapCanvas sparks={[spark('a', 12.97), spark('b', 12.98)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={onSelect} />);
    const markers = screen.getAllByTestId('marker');
    expect(markers).toHaveLength(2);
    expect(markers[0]).toHaveAttribute('data-lat', '12.97');
    await userEvent.click(markers[1]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('complementary', { name: 'Preview: b' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('closes the preview with the close button', async () => {
    render(<MapCanvas sparks={[spark('a', 12.97)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    await userEvent.click(screen.getByTestId('marker'));
    await userEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('merges Sparks that overlap on screen into one numbered cluster marker that zooms in', async () => {
    render(<MapCanvas sparks={[spark('a', 12.97), spark('b', 12.9701)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    const markers = screen.getAllByTestId('marker');
    expect(markers).toHaveLength(1);
    await userEvent.click(markers[0]);
    expect(mapApi.fitBounds).toHaveBeenCalled();
  });

  it('has zoom controls, and a locate button that flies to me when known or asks for my location when not', async () => {
    const onLocate = vi.fn();
    const { rerender } = render(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} onLocate={onLocate} />);
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    await userEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(mapApi.zoomIn).toHaveBeenCalled();
    expect(mapApi.zoomOut).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Centre on my location' }));
    expect(onLocate).toHaveBeenCalledTimes(1);
    expect(mapApi.flyTo).not.toHaveBeenCalled();
    rerender(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={{ lat: 12.9, lng: 77.6 }} onSelect={() => {}} onLocate={onLocate} />);
    await userEvent.click(screen.getByRole('button', { name: 'Centre on my location' }));
    expect(mapApi.flyTo).toHaveBeenCalled();
    expect(onLocate).toHaveBeenCalledTimes(1);
  });

  it('fits the search area into the part of the map that is not covered, using the insets', () => {
    mapApi.fitBounds.mockClear();
    render(
      <MapCanvas sparks={[]} radiusM={3000} insets={{ top: 200, right: 0, bottom: 300, left: 0 }} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />,
    );
    const [, options] = mapApi.fitBounds.mock.calls[0];
    expect(options.paddingTopLeft).toEqual([24, 224]);
    expect(options.paddingBottomRight).toEqual([24, 324]);
  });

  it('draws the 500 m approximate-area circle only for the selected Spark', () => {
    const { rerender } = render(<MapCanvas sparks={[spark('a', 12.97)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.queryByTestId('circle')).not.toBeInTheDocument();
    rerender(<MapCanvas sparks={[spark('a', 12.97)]} selectedId="a" center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.getByTestId('circle')).toHaveAttribute('data-radius', '500');
  });

  it('draws the search-radius circle when a radius is given and fits the map to it', () => {
    render(<MapCanvas sparks={[]} radiusM={3000} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.getByTestId('circle')).toHaveAttribute('data-radius', '3000');
    expect(mapApi.fitBounds).toHaveBeenCalled();
  });

  it('adds a marker for the user location', () => {
    render(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={{ lat: 12.9, lng: 77.6 }} onSelect={() => {}} />);
    expect(screen.getAllByTestId('marker')).toHaveLength(1);
  });

  it('renders tiles and attribution in development', () => {
    render(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.getByTestId('tiles')).toBeInTheDocument();
    expect(screen.getByTestId('attribution')).toBeInTheDocument();
  });
});
