import { useEffect, useState, type KeyboardEvent } from 'react';
import { Button, Icon } from '../../design';
import type { Place } from '../../format';
import { PlaceList } from './PlaceList';
import { PlaceMapDialog } from './PlaceMapDialog';
import { usePlaceSearch } from './usePlaceSearch';

export const AUTOCOMPLETE_PAUSE_MS = 350;
const AUTOCOMPLETE_MIN_CHARS = 3;

/** Shows the chosen place. "Change" searches as you type; "Pick on map" drops a pin. Used by the Create form. */
export function PlacePicker({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const [editing, setEditing] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [q, setQ] = useState('');
  const places = usePlaceSearch();
  const { search, clear } = places;

  // Autocomplete: search after a short pause once there are a few characters. Enter still searches at once.
  useEffect(() => {
    if (!editing || q.trim().length < AUTOCOMPLETE_MIN_CHARS) return;
    const t = setTimeout(() => void search(q), AUTOCOMPLETE_PAUSE_MS);
    return () => clearTimeout(t);
  }, [q, editing, search]);

  function pick(p: Place) {
    onChange(p);
    setEditing(false);
    setQ('');
    clear();
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault(); // never submit the Create form from here
      if (q.trim().length >= 2) void search(q);
    }
    if (e.key === 'Escape') {
      setEditing(false);
      clear();
    }
  }

  return (
    <div className="sp-field">
      <span className="sp-field__label">Area</span>
      {!editing ? (
        <div className="sp-picker">
          <Icon name="map-pin" size={16} />
          <span className="sp-picker__name">{value.name}</span>
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)} aria-label="Change area">
            Change
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setMapOpen(true)}>
            Pick on map
          </Button>
        </div>
      ) : (
        <div className="sp-places">
          <div className="sp-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              role="searchbox"
              aria-label="Search for a place"
              placeholder="Neighbourhood, town or landmark"
              value={q}
              autoFocus
              onChange={(e) => {
                setQ(e.target.value);
                clear();
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <PlaceList results={places.results} loading={places.loading} error={places.error} onPick={pick} />
        </div>
      )}
      <span className="sp-field__hint">Shown on the map as an approximate area</span>
      <PlaceMapDialog
        open={mapOpen}
        onOpenChange={setMapOpen}
        start={value}
        onPick={(p) => {
          onChange(p);
          setEditing(false);
        }}
      />
    </div>
  );
}
