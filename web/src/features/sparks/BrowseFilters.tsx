import { useState, type FocusEvent, type KeyboardEvent } from 'react';
import { Chip, Icon, Segmented } from '../../design';
import type { Place } from '../../format';
import { CATEGORY_META, CATEGORY_ORDER } from '../../lib/categories';
import { useBrowse } from '../shell/ShellContext';
import { PlaceList } from './PlaceList';
import { usePlaceSearch } from './usePlaceSearch';
import { RADIUS_OPTIONS_KM } from './useBrowseState';

export function ScopeToggle() {
  const b = useBrowse();
  return (
    <Segmented
      label="Show"
      value={b.scope}
      options={[
        { value: 'nearby', label: 'Nearby' },
        { value: 'mine', label: 'My Sparks' },
      ]}
      onChange={b.setScope}
    />
  );
}

export function BrowseFilters({ floating = false }: { floating?: boolean }) {
  const b = useBrowse();
  const places = usePlaceSearch();
  const [open, setOpen] = useState(false);
  const term = b.query.trim();

  function close() {
    setOpen(false);
    places.clear();
  }
  function pick(p: Place) {
    b.setPlace(p);
    b.setQuery('');
    close();
  }
  function onBlur(e: FocusEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && term.length >= 2) {
      e.preventDefault();
      void places.search(term);
    }
  }

  return (
    <div className={`sp-filters${floating ? ' sp-filters--floating' : ''}`}>
      {!floating && <ScopeToggle />}
      <div className="sp-places" onBlur={onBlur} onKeyDown={onKeyDown}>
        <div className="sp-search">
          <Icon name="search" size={18} />
          <input
            type="search"
            role="searchbox"
            aria-label="Search Sparks"
            placeholder="Search Sparks or any place…"
            value={b.query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              b.setQuery(e.target.value);
              places.clear();
              setOpen(true);
            }}
          />
        </div>
        {open && (
          <div className="sp-places__panel">
            {term.length >= 2 && places.results === null && !places.loading && !places.error && (
              <button type="button" className="sp-places__action" onClick={() => void places.search(term)}>
                <Icon name="search" size={16} />
                <span>{`Find a place called “${term}”`}</span>
              </button>
            )}
            <PlaceList results={places.results} loading={places.loading} error={places.error} onPick={pick} />
            {!b.locationDenied && (
              <button
                type="button"
                className="sp-places__action"
                onClick={() => {
                  b.centreOnMe();
                  b.setQuery('');
                  close();
                }}
              >
                <Icon name="locate" size={16} />
                <span>Use my location</span>
              </button>
            )}
          </div>
        )}
      </div>
      <div className="sp-chips" role="group" aria-label="Category">
        <Chip selected={b.category === ''} onClick={() => b.setCategory('')}>
          All
        </Chip>
        {CATEGORY_ORDER.map((c) => (
          <Chip key={c} icon={CATEGORY_META[c].icon} selected={b.category === c} onClick={() => b.setCategory(c)}>
            {CATEGORY_META[c].label}
          </Chip>
        ))}
      </div>
      {b.scope === 'nearby' && (
        <div className="sp-chips sp-chips--within" role="group" aria-label="Distance">
          <span className="sp-chips__label">Within</span>
          {RADIUS_OPTIONS_KM.map((km) => (
            <Chip key={km} selected={b.radiusKm === km} onClick={() => b.setRadiusKm(km)}>
              {`${km} km`}
            </Chip>
          ))}
        </div>
      )}
      {b.locationDenied && (
        <p className="sp-note">Location is off. Search for a place above to explore Sparks there.</p>
      )}
    </div>
  );
}
