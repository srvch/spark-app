import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { Icon, PillSelect, Segmented } from '../../design';
import type { Place } from '../../format';
import { CATEGORY_META, CATEGORY_ORDER } from '../../lib/categories';
import { useBrowse } from '../shell/ShellContext';
import { PlaceList } from './PlaceList';
import { usePlaceSearch } from './usePlaceSearch';
import { RADIUS_OPTIONS_KM } from './useBrowseState';
import { WHEN_OPTIONS } from '../../lib/whenFilter';
import { FollowCategory } from '../trust/FollowCategory';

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

export function BrowseFilters({ floating = false, onBottomChange }: { floating?: boolean; onBottomChange?: (bottom: number) => void }) {
  const b = useBrowse();
  const places = usePlaceSearch();
  const [open, setOpen] = useState(false);
  const term = b.query.trim();
  const root = useRef<HTMLDivElement>(null);

  // The floating controls cover the top of the map: report where they end so the map can centre below them.
  useEffect(() => {
    const el = root.current;
    if (!floating || !el || !onBottomChange) return;
    const report = () => onBottomChange(Math.round(el.getBoundingClientRect().bottom));
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [floating, onBottomChange]);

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
    <div ref={root} className={`sp-filters${floating ? ' sp-filters--floating' : ''}`}>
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
      <div className="sp-filterrow">
        <PillSelect
          label="Category"
          value={b.category}
          options={[{ value: '', label: 'All categories' }, ...CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_META[c].label }))]}
          onChange={b.setCategory}
        />
        <PillSelect
          label="When"
          value={b.when}
          options={WHEN_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          onChange={b.setWhen}
        />
        <button type="button" className={`sp-chip${b.verifiedOnly ? ' sp-chip--on' : ''}`} aria-pressed={b.verifiedOnly} onClick={() => b.setVerifiedOnly(!b.verifiedOnly)}>
          Verified only
        </button>
        {b.scope === 'nearby' && (
          <PillSelect label="Distance" value={b.radiusKm} options={RADIUS_OPTIONS_KM.map((km) => ({ value: km, label: `${km} km` }))} onChange={b.setRadiusKm} />
        )}
      </div>
      {b.category && b.scope === 'nearby' && (
        <FollowCategory category={b.category} center={b.center} radiusKm={b.radiusKm} areaLabel={b.place.name} />
      )}
      {b.locationDenied && !floating && (
        <p className="sp-note">Location is off. Search for a place above to explore Sparks there.</p>
      )}
    </div>
  );
}
