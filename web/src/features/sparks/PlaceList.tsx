import { Icon } from '../../design';
import type { Place } from '../../format';

export interface PlaceListProps {
  results: Place[] | null;
  loading: boolean;
  error: string;
  onPick: (p: Place) => void;
}

/** Result list for a place search (shared by the Browse search bar and the Create form). */
export function PlaceList({ results, loading, error, onPick }: PlaceListProps) {
  if (loading) return <p className="sp-places__note" role="status">Searching…</p>;
  if (error) return <p className="sp-places__note sp-places__note--error" role="alert">{error}</p>;
  if (results === null) return null;
  if (results.length === 0) return <p className="sp-places__note" role="status">No places found. Try a nearby town or landmark.</p>;
  return (
    <ul className="sp-places__list" role="listbox" aria-label="Places">
      {results.map((p, i) => (
        <li key={`${p.lat},${p.lng},${i}`} role="option" aria-selected={false} tabIndex={0} onClick={() => onPick(p)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(p))}>
          <Icon name="map-pin" size={16} />
          <span>
            <strong>{p.name}</strong>
            {p.label && p.label !== p.name && <small>{p.label}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}
