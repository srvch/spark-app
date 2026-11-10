import { useEffect, useMemo } from 'react';
import { AttributionControl, Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import type { SparkSummary } from '../../format';
import { useColorScheme, usePrefersReducedMotion } from '../../lib/media';
import { resolveTiles } from './mapStyle';
import { pinIcon, userIcon } from './pin';
import './MapCanvas.css';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapCanvasProps {
  sparks: SparkSummary[];
  selectedId?: string | null;
  center: LatLng;
  userLocation: LatLng | null;
  onSelect: (id: string) => void;
}

function MapController({ center, selected }: { center: LatLng; selected?: SparkSummary }) {
  const map = useMap();
  const reduce = usePrefersReducedMotion();

  useEffect(() => {
    if (!selected) return;
    const zoom = Math.max(map.getZoom(), 14);
    if (reduce) map.setView([selected.lat, selected.lng], zoom, { animate: false });
    else map.flyTo([selected.lat, selected.lng], zoom, { duration: 0.6 });
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selected) return;
    map.setView([center.lat, center.lng], map.getZoom(), { animate: !reduce });
  }, [center.lat, center.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

export function MapCanvas({ sparks, selectedId = null, center, userLocation, onSelect }: MapCanvasProps) {
  const scheme = useColorScheme();
  const tiles = useMemo(() => resolveTiles(scheme), [scheme]);
  const selected = sparks.find((s) => s.id === selectedId);

  return (
    <div className={`sp-map${tiles?.url.includes('tile.openstreetmap.org') ? ' sp-map--muted' : ''}`} data-scheme={scheme} data-testid="map-canvas">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={13}
        zoomControl={false}
        attributionControl={false}
        className="sp-map__leaflet"
      >
        {tiles && <TileLayer key={scheme} url={tiles.url} attribution={tiles.attribution} />}
        <AttributionControl position="topright" prefix={false} />
        <MapController center={center} selected={selected} />
        {userLocation && <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} interactive={false} />}
        {sparks.map((s, i) => (
          <Marker
            key={`${s.id}:${s.id === selectedId}`}
            position={[s.lat, s.lng]}
            icon={pinIcon(s.category, { selected: s.id === selectedId, index: i })}
            keyboard
            title={s.title}
            eventHandlers={{ click: () => onSelect(s.id) }}
          />
        ))}
        {selected && <Circle center={[selected.lat, selected.lng]} radius={500} pathOptions={{ className: 'sp-radius', weight: 1.5 }} />}
      </MapContainer>
      {!tiles && (
        <p className="sp-map__notice" role="status">
          Map tiles are not configured.
        </p>
      )}
    </div>
  );
}
