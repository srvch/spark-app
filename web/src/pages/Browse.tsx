import { useEffect, useState } from 'react';
import { api } from '../api';
import { SparkCard } from '../components/SparkCard';
import { SparkMap } from '../components/SparkMap';
import { CATEGORY_LABELS, isInBengaluru, NEIGHBOURHOODS, type SparkSummary } from '../format';

const DEFAULT_CENTER = NEIGHBOURHOODS[NEIGHBOURHOODS.length - 1];

export function Browse() {
  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [locationDenied, setLocationDenied] = useState(false);
  const [outsideBengaluru, setOutsideBengaluru] = useState(false);
  const [areaName, setAreaName] = useState(DEFAULT_CENTER.name);
  const [category, setCategory] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!('geolocation' in navigator)) return setLocationDenied(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude, longitude } = p.coords;
        if (isInBengaluru(latitude, longitude)) setCenter({ lat: latitude, lng: longitude });
        else setOutsideBengaluru(true);
      },
      () => setLocationDenied(true),
      { timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: '8000' });
    if (category) q.set('category', category);
    api<SparkSummary[]>(`/sparks?${q}`)
      .then((r) => {
        if (cancelled) return;
        setSparks(r);
        setError('');
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [center, category]);

  return (
    <>
      <h1>Sparks near you</h1>
      {outsideBengaluru && (
        <p className="muted">You seem to be outside Bengaluru. Spark is live in Bengaluru only, so pick an area to explore.</p>
      )}
      {(locationDenied || outsideBengaluru) && (
        <label>
          Location is off. Pick your area
          <select value={areaName} onChange={(e) => {
            const n = NEIGHBOURHOODS.find((x) => x.name === e.target.value);
            if (n) {
              setAreaName(n.name);
              setCenter({ lat: n.lat, lng: n.lng });
            }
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
