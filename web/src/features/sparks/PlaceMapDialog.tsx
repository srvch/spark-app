import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, useMapEvents } from 'react-leaflet';
import { api } from '../../api';
import { Button, Modal } from '../../design';
import type { Place } from '../../format';
import { useColorScheme } from '../../lib/media';
import { resolveTiles } from '../map/mapStyle';
import './placeMap.css';

export const PICKED_NAME = 'Pinned spot';
const NAME_PAUSE_MS = 400; // wait for the map to settle before looking up the name

function CentreWatcher({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  useMapEvents({
    moveend(e) {
      const c = e.target.getCenter();
      onMove(c.lat, c.lng);
    },
  });
  return null;
}

/** Drag the map under a fixed pin; "Use this spot" returns the name and coordinates under the pin. */
export function PlaceMapDialog({ open, onOpenChange, start, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; start: Place; onPick: (p: Place) => void }) {
  const scheme = useColorScheme();
  const tiles = useMemo(() => resolveTiles(scheme), [scheme]);
  const [centre, setCentre] = useState({ lat: start.lat, lng: start.lng });
  const [name, setName] = useState(start.name);
  const [looking, setLooking] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (open) {
      setCentre({ lat: start.lat, lng: start.lng });
      setName(start.name);
    }
  }, [open, start.lat, start.lng, start.name]);

  useEffect(() => {
    if (!open) return;
    const id = ++seq.current;
    setLooking(true);
    const t = setTimeout(() => {
      api<Place | null>(`/geocode/reverse?lat=${centre.lat}&lng=${centre.lng}`)
        .then((r) => {
          if (id === seq.current) setName(r?.name ?? PICKED_NAME);
        })
        .catch(() => {
          if (id === seq.current) setName(PICKED_NAME);
        })
        .finally(() => {
          if (id === seq.current) setLooking(false);
        });
    }, NAME_PAUSE_MS);
    return () => clearTimeout(t);
  }, [centre.lat, centre.lng, open]);

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Pick on map" variant="dialog">
      <div className="sp-pickmap">
        <header className="sp-pagehead">
          <span className="sp-eyebrow">Area</span>
          <h2 className="sp-title">Pick on map</h2>
          <p className="sp-pagehead__sub">Drag the map so the pin sits on the area. Only a rough spot is shown until people join.</p>
        </header>
        <div className="sp-pickmap__map">
          {open && (
            <MapContainer center={[start.lat, start.lng]} zoom={14} zoomControl={false} attributionControl={false} className="sp-pickmap__leaflet">
              {tiles && <TileLayer key={scheme} url={tiles.url} attribution={tiles.attribution} />}
              <CentreWatcher onMove={(lat, lng) => setCentre({ lat, lng })} />
            </MapContainer>
          )}
          <span className="sp-pickmap__pin" aria-hidden="true" />
        </div>
        <p className="sp-muted" role="status">{looking ? 'Finding the name…' : name}</p>
        <Button
          disabled={looking}
          onClick={() => {
            onPick({ name: name || PICKED_NAME, lat: centre.lat, lng: centre.lng });
            onOpenChange(false);
          }}
        >
          Use this spot
        </Button>
      </div>
    </Modal>
  );
}
