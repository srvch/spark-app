import { useEffect, useState } from 'react';
import { api } from '../api';
import { SparkCard } from '../components/SparkCard';
import { SparkMap } from '../components/SparkMap';
import { CATEGORY_LABELS, NEIGHBOURHOODS, type SparkSummary } from '../format';

const DEFAULT_CENTER = NEIGHBOURHOODS[NEIGHBOURHOODS.length - 1];

export function Browse() {
  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [locationDenied, setLocationDenied] = useState(false);
  const [category, setCategory] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!('geolocation' in navigator)) return setLocationDenied(true);
    navigator.geolocation.getCurrentPosition(
      (p) => setCenter({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setLocationDenied(true),
      { timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: '8000' });
    if (category) q.set('category', category);
    api<SparkSummary[]>(`/sparks?${q}`)
      .then((r) => {
        setSparks(r);
        setError('');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [center, category]);

  return (
    <>
      <h1>Sparks near you</h1>
      {locationDenied && (
        <label>
          Location is off. Pick your area
          <select onChange={(e) => {
            const n = NEIGHBOURHOODS.find((x) => x.name === e.target.value);
            if (n) setCenter({ lat: n.lat, lng: n.lng });
          }}>
            {NEIGHBOURHOODS.map((n) => <option key={n.name}>{n.name}</option>)}
          </select>
        </label>
      )}
      <SparkMap center={center} sparks={sparks} />
      <div className="row" role="group" aria-label="Category">
        <button className={category === '' ? '' : 'secondary'} onClick={() => setCategory('')}>All</button>
        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
          <button key={k} className={category === k ? '' : 'secondary'} onClick={() => setCategory(k)}>{v}</button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && sparks.length === 0 && !error && <p className="muted">No Sparks nearby yet. Be the first to create one.</p>}
      {sparks.map((s) => <SparkCard key={s.id} spark={s} />)}
    </>
  );
}
