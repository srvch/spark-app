import { useState, type KeyboardEvent } from 'react';
import { Button, Icon } from '../../design';
import type { Place } from '../../format';
import { PlaceList } from './PlaceList';
import { usePlaceSearch } from './usePlaceSearch';

/** Shows the chosen place; "Change" opens an inline place search. Used by the Create form. */
export function PlacePicker({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState('');
  const places = usePlaceSearch();

  function pick(p: Place) {
    onChange(p);
    setEditing(false);
    setQ('');
    places.clear();
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault(); // never submit the Create form from here
      if (q.trim().length >= 2) void places.search(q);
    }
    if (e.key === 'Escape') {
      setEditing(false);
      places.clear();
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
        </div>
      ) : (
        <div className="sp-places">
          <div className="sp-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              role="searchbox"
              aria-label="Search for a place"
              placeholder="Neighbourhood, town or landmark, then press Enter"
              value={q}
              autoFocus
              onChange={(e) => {
                setQ(e.target.value);
                places.clear();
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <PlaceList results={places.results} loading={places.loading} error={places.error} onPick={pick} />
        </div>
      )}
      <span className="sp-field__hint">Shown on the map as an approximate area</span>
    </div>
  );
}
