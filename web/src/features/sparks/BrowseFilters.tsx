import { Chip, Icon } from '../../design';
import { NEIGHBOURHOODS } from '../../format';
import { CATEGORY_META, CATEGORY_ORDER } from '../../lib/categories';
import { useBrowse } from '../shell/ShellContext';

export function BrowseFilters({ floating = false }: { floating?: boolean }) {
  const b = useBrowse();
  return (
    <div className={`sp-filters${floating ? ' sp-filters--floating' : ''}`}>
      <div className="sp-search">
        <Icon name="search" size={18} />
        <input
          type="search"
          role="searchbox"
          aria-label="Search Sparks"
          placeholder="Search Sparks, areas…"
          value={b.query}
          onChange={(e) => b.setQuery(e.target.value)}
        />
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
      {(b.locationDenied || b.outsideBengaluru) && (
        <div className="sp-area">
          {b.outsideBengaluru ? (
            <p className="sp-note">You seem to be outside Bengaluru. Spark is live in Bengaluru only, so pick an area to explore.</p>
          ) : (
            <p className="sp-note">Location is off. Pick your area.</p>
          )}
          <select className="sp-area__select" aria-label="Area" value={b.areaName} onChange={(e) => b.pickArea(e.target.value)}>
            {NEIGHBOURHOODS.map((n) => (
              <option key={n.name} value={n.name}>
                {n.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
