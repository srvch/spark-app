import { useEffect, useMemo, useRef, useState } from 'react';
import { latLngBounds } from 'leaflet';
import { AttributionControl, Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Icon } from '../../design';
import type { SparkSummary } from '../../format';
import { useColorScheme, usePrefersReducedMotion } from '../../lib/media';
import { fitPadding, NO_INSETS, usableInsets, visibleShift, type Insets } from '../../lib/mapInsets';
import { clusterPoints } from './cluster';
import { radiusBounds } from './radius';
import { resolveTiles } from './mapStyle';
import { PinPreview } from './PinPreview';
import { cachedClusterIcon, cachedPinIcon, userIcon } from './pin';
import './MapCanvas.css';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapCanvasProps {
  sparks: SparkSummary[];
  selectedId?: string | null;
  hoveredId?: string | null;
  /** Search radius in metres; draws the area and fits the map to it. Omit on My Sparks. */
  radiusM?: number;
  /** Parts of the map covered by other UI; the map centres on what is left. */
  insets?: Insets;
  center: LatLng;
  userLocation: LatLng | null;
  /** Called when the user asks to open a Spark from the map (preview card → View details). */
  onSelect: (id: string) => void;
  /** Called by the locate button when the user's location is not known yet (should ask for it). */
  onLocate?: () => void;
}

const CLUSTER_RADIUS_PX = 38;

function MapController({ center, selected, radiusM, insets }: { center: LatLng; selected?: SparkSummary; radiusM?: number; insets: Insets }) {
  const map = useMap();
  const reduce = usePrefersReducedMotion();
  const usable = usableInsets(insets, map.getSize());

  /** The map centre that makes `target` appear in the middle of the uncovered part of the map. */
  const centreFor = (target: LatLng, zoom: number) => {
    const { dx, dy } = visibleShift(usable);
    return map.unproject(map.project([target.lat, target.lng], zoom).subtract([dx, dy]), zoom);
  };

  useEffect(() => {
    if (!selected) return;
    const zoom = Math.max(map.getZoom(), 14);
    const c = centreFor(selected, zoom);
    if (reduce) map.setView(c, zoom, { animate: false });
    else map.flyTo(c, zoom, { duration: 0.6 });
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selected) return;
    if (radiusM) map.fitBounds(radiusBounds(center, radiusM), { ...fitPadding(usable), animate: !reduce });
    else map.setView(centreFor(center, map.getZoom()), map.getZoom(), { animate: !reduce });
  }, [center.lat, center.lng, radiusM, usable.top, usable.right, usable.bottom, usable.left]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

function Pins({ sparks, selectedId, hoveredId, onPick }: { sparks: SparkSummary[]; selectedId: string | null; hoveredId: string | null; onPick: (id: string) => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  // Clusters depend on zoom only (pixel distances are pan-invariant); a Spark that is selected or hovered stays its own pin.
  const clusters = useMemo(
    () =>
      clusterPoints(
        sparks,
        (p) => map.latLngToContainerPoint([p.lat, p.lng]),
        CLUSTER_RADIUS_PX,
      ),
    [sparks, zoom, map], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <>
      {clusters.map((c) => {
        if (c.items.length === 1 || c.items.some((s) => s.id === selectedId)) {
          return c.items.map((s) => (
            <Marker
              key={s.id}
              position={[s.lat, s.lng]}
              icon={cachedPinIcon(s.category, { selected: s.id === selectedId, hovered: s.id === hoveredId, index: sparks.indexOf(s) })}
              keyboard
              title={s.title}
              eventHandlers={{ click: () => onPick(s.id) }}
            />
          ));
        }
        return (
          <Marker
            key={`c:${c.items.map((s) => s.id).join(',')}`}
            position={[c.lat, c.lng]}
            icon={cachedClusterIcon(c.items.length)}
            keyboard
            title={`${c.items.length} Sparks here`}
            eventHandlers={{
              click: () => map.fitBounds(latLngBounds(c.items.map((s) => [s.lat, s.lng] as [number, number])), { padding: [80, 80], maxZoom: 17 }),
            }}
          />
        );
      })}
    </>
  );
}

function MapControls({ userLocation, onLocate }: { userLocation: LatLng | null; onLocate?: () => void }) {
  const map = useMap();
  const ref = useRef<HTMLDivElement>(null);
  // Keep drags and double-clicks on the buttons from reaching the map. Not `click`: React listens for it at the root,
  // so stopping it here (as Leaflet's disableClickPropagation does) would silence the buttons.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    const events = ['mousedown', 'dblclick', 'touchstart'];
    events.forEach((n) => el.addEventListener(n, stop));
    return () => events.forEach((n) => el.removeEventListener(n, stop));
  }, []);
  return (
    <div className="sp-mapctl" ref={ref}>
      <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}>
        <Icon name="plus" size={18} />
      </button>
      <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}>
        <Icon name="minus" size={18} />
      </button>
      <button
        type="button"
        aria-label="Centre on my location"
        onClick={() => (userLocation ? map.flyTo([userLocation.lat, userLocation.lng], Math.max(map.getZoom(), 15)) : onLocate?.())}
      >
        <Icon name="locate" size={18} />
      </button>
    </div>
  );
}

export function MapCanvas({ sparks, selectedId = null, hoveredId = null, radiusM, insets = NO_INSETS, center, userLocation, onSelect, onLocate }: MapCanvasProps) {
  const scheme = useColorScheme();
  const tiles = useMemo(() => resolveTiles(scheme), [scheme]);
  const selected = sparks.find((s) => s.id === selectedId);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = sparks.find((s) => s.id === previewId);

  return (
    <div className={`sp-map${tiles?.url.includes('tile.openstreetmap.org') ? ' sp-map--muted' : ''}`} data-scheme={scheme} data-testid="map-canvas">
      <MapContainer center={[center.lat, center.lng]} zoom={13} zoomControl={false} attributionControl={false} className="sp-map__leaflet">
        {tiles && <TileLayer key={scheme} url={tiles.url} attribution={tiles.attribution} />}
        <AttributionControl position="bottomleft" prefix={false} />
        <MapController center={center} selected={selected} radiusM={radiusM} insets={insets} />
        {userLocation && <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} interactive={false} />}
        <Pins sparks={sparks} selectedId={selectedId} hoveredId={hoveredId} onPick={setPreviewId} />
        {radiusM && <Circle center={[center.lat, center.lng]} radius={radiusM} interactive={false} pathOptions={{ className: 'sp-radius-area', weight: 1.5, dashArray: '6 6' }} />}
        {selected && <Circle center={[selected.lat, selected.lng]} radius={500} pathOptions={{ className: 'sp-radius', weight: 1.5 }} />}
        <MapControls userLocation={userLocation} onLocate={onLocate} />
      </MapContainer>
      {preview && selectedId !== preview.id && (
        <PinPreview
          spark={preview}
          onOpen={(id) => {
            setPreviewId(null);
            onSelect(id);
          }}
          onClose={() => setPreviewId(null)}
        />
      )}
      {!tiles && (
        <p className="sp-map__notice" role="status">
          Map tiles are not configured.
        </p>
      )}
    </div>
  );
}
