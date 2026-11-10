import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CATEGORY_LABELS, NEIGHBOURHOODS } from '../format';

function defaultStart(): string {
  const d = new Date(Date.now() + 2 * 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CreateSpark() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('study');
  const [area, setArea] = useState(NEIGHBOURHOODS[0].name);
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState(defaultStart());
  const [durationMin, setDurationMin] = useState(60);
  const [capacity, setCapacity] = useState(6);
  const [joinMode, setJoinMode] = useState<'instant' | 'approval'>('instant');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const n = NEIGHBOURHOODS.find((x) => x.name === area)!;
      const { id } = await api<{ id: string }>('/sparks', {
        body: {
          title, description, category, areaLabel: n.name, venueText: venue,
          lat: n.lat, lng: n.lng, startsAt: new Date(startsAt).toISOString(),
          durationMin, capacity, joinMode,
        },
      });
      navigate(`/sparks/${id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the Spark');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h1>Create a Spark</h1>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
      <label>Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>Area (shown on the map)
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          {NEIGHBOURHOODS.map((n) => <option key={n.name}>{n.name}</option>)}
        </select>
      </label>
      <label>Exact venue (shown only to people who join)
        <input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} required />
      </label>
      <label>Starts at<input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required /></label>
      <label>Duration
        <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))}>
          {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
      </label>
      <label>Max people (including you)
        <input type="number" min={2} max={20} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
      </label>
      <label>Joining
        <select value={joinMode} onChange={(e) => setJoinMode(e.target.value as 'instant' | 'approval')}>
          <option value="instant">Anyone can join instantly</option>
          <option value="approval">I approve each request</option>
        </select>
      </label>
      <label>Description (optional)
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>Create Spark</button>
    </form>
  );
}
