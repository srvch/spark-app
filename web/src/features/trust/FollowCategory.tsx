import { useState } from 'react';
import { api, ApiError } from '../../api';
import { CATEGORY_META, type Category } from '../../lib/categories';
import { useFollows } from './useFollows';

/** "Follow Fitness nearby": get told when a new Spark of this category starts near here. */
export function FollowCategory({
  category,
  center,
  radiusKm,
  areaLabel,
}: {
  category: Category;
  center: { lat: number; lng: number };
  radiusKm: number;
  areaLabel: string;
}) {
  const { items, refresh } = useFollows();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const following = items.some((f) => f.kind === 'category' && f.target === category);
  const label = CATEGORY_META[category].label;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      if (following) await api(`/follows/category/${category}`, { method: 'DELETE' });
      else await api('/follows', { body: { kind: 'category', target: category, lat: center.lat, lng: center.lng, radiusKm, areaLabel } });
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update following');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sp-followcat">
      <button type="button" className={`sp-chip${following ? ' sp-chip--on' : ''}`} aria-pressed={following} disabled={busy} onClick={() => void toggle()}>
        {following ? `Following ${label} nearby` : `Follow ${label} nearby`}
      </button>
      {error && <span className="sp-note" role="alert">{error}</span>}
    </div>
  );
}
