import { useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Button, Field, Icon, PillSelect, Segmented } from '../../design';
import { FALLBACK_PLACE, type Place } from '../../format';
import { CATEGORY_IMAGE, CATEGORY_META, CATEGORY_ORDER, type Category } from '../../lib/categories';
import { useBrowseOptional } from '../shell/ShellContext';
import { PlacePicker } from './PlacePicker';
import './create.css';

function defaultStart(): string {
  const d = new Date(Date.now() + 2 * 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DURATIONS = [
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '60 min' },
  { value: 90, label: '90 min' },
];

const JOIN_MODES = [
  { value: 'instant' as const, label: 'Anyone joins', hint: 'Join straight away' },
  { value: 'approval' as const, label: 'I approve', hint: 'You accept each person' },
];

export function CreateSpark() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('study');
  const browse = useBrowseOptional();
  const [place, setPlace] = useState<Place>(browse?.place ?? FALLBACK_PLACE);
  const [venue, setVenue] = useState('');
  const [startsAt, setStartsAt] = useState(defaultStart());
  const [durationMin, setDurationMin] = useState(60);
  const [capacity, setCapacity] = useState(6);
  const [joinMode, setJoinMode] = useState<'instant' | 'approval'>('instant');
  const [skill, setSkill] = useState<'any' | 'beginner' | 'intermediate'>('any');
  const [audience, setAudience] = useState<'everyone' | 'verified'>('everyone');
  const [repeat, setRepeat] = useState<'none' | 'week'>('none');
  const [weeks, setWeeks] = useState<'4' | '8' | '12' | 'open'>('4');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/sparks', {
        body: {
          title, description, category, areaLabel: place.name, venueText: venue,
          lat: place.lat, lng: place.lng, startsAt: new Date(startsAt).toISOString(),
          durationMin, capacity, joinMode, skill, audience,
          repeat: repeat === 'week' ? (weeks === 'open' ? { every: 'week' } : { every: 'week', times: Number(weeks) }) : undefined,
        },
      });
      navigate(`/sparks/${id}?share=1`); // land on the Spark with the share dialog open
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the Spark');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="sp-form sp-create" onSubmit={submit}>
      <div className="sp-create__hero" style={{ '--cat': `var(${CATEGORY_META[category].cssVar})` } as CSSProperties}>
        <span className="sp-create__heroIcon" aria-hidden="true">
          <img src={CATEGORY_IMAGE[category]} alt="" width={52} height={52} />
        </span>
        <span className="sp-create__heroText">
          <span className="sp-create__heroKicker">{CATEGORY_META[category].label}</span>
          <strong>{title.trim() || `${CATEGORY_META[category].label} Spark`}</strong>
          <span className="sp-create__heroMeta">{`${durationMin} min · ${capacity} spots${repeat === 'week' ? ' · weekly' : ''}`}</span>
        </span>
      </div>

      <header className="sp-form__head">
        <span className="sp-eyebrow">New Spark</span>
        <h2 className="sp-form__title sp-title">Create a Spark</h2>
        <p className="sp-muted">Pick a place and time. People nearby can join.</p>
      </header>

      <Field label="Title">
        <input className="sp-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Morning yoga" />
      </Field>

      <div className="sp-field">
        <span className="sp-field__label">What is it?</span>
        <div className="sp-cattiles" role="group" aria-label="Category">
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              type="button"
              className="sp-cattile"
              style={{ '--cat': `var(${CATEGORY_META[c].cssVar})` } as CSSProperties}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              <span className="sp-cattile__icon" aria-hidden="true">
                <img src={CATEGORY_IMAGE[c]} alt="" width={40} height={40} />
              </span>
              <span className="sp-cattile__label">{CATEGORY_META[c].label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="sp-form__section">
      <PlacePicker value={place} onChange={setPlace} />

      <Field label="Exact venue" hint="Shown only to people who join">
        <input className="sp-input" value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} required placeholder="Table by the window, Blue Tokai" />
      </Field>
      </div>

      <div className="sp-form__row">
        <Field label="Starts at" hint="Your local time">
          <input className="sp-input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        </Field>
        <Field label="Max people" hint="Including you">
          <input className="sp-input" type="number" min={2} max={20} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
        </Field>
      </div>

      <div className="sp-field">
        <span className="sp-field__label">Duration</span>
        <Segmented label="Duration" value={durationMin} options={DURATIONS} onChange={setDurationMin} />
      </div>

      <div className="sp-field">
        <span className="sp-field__label">Repeat</span>
        <Segmented
          label="Repeat"
          value={repeat}
          options={[
            { value: 'none' as const, label: 'One time', hint: 'Just this once' },
            { value: 'week' as const, label: 'Every week', hint: 'Same time, every week' },
          ]}
          onChange={setRepeat}
        />
        {repeat === 'week' && (
          <>
            <PillSelect
              label="For"
              value={weeks}
              options={[
                { value: '4' as const, label: '4 weeks' },
                { value: '8' as const, label: '8 weeks' },
                { value: '12' as const, label: '12 weeks' },
                { value: 'open' as const, label: 'Until I stop' },
              ]}
              onChange={setWeeks}
            />
            <p className="sp-muted">Each week is created a week ahead. People who came last time get a note to join.</p>
          </>
        )}
      </div>

      <div className="sp-field">
        <span className="sp-field__label">Level</span>
        <Segmented
          label="Level"
          value={skill}
          options={[
            { value: 'any' as const, label: 'Any level', hint: 'Everyone welcome' },
            { value: 'beginner' as const, label: 'Beginner', hint: 'New to it' },
            { value: 'intermediate' as const, label: 'Intermediate', hint: 'Some experience' },
          ]}
          onChange={setSkill}
        />
        <span className="sp-field__hint">Helps people turn up prepared</span>
      </div>

      <div className="sp-field">
        <span className="sp-field__label">Who can join</span>
        <Segmented
          label="Who can join"
          value={audience}
          options={[
            { value: 'everyone' as const, label: 'Anyone', hint: 'Any neighbour' },
            { value: 'verified' as const, label: 'Verified only', hint: 'Phone-verified members' },
          ]}
          onChange={setAudience}
        />
      </div>

      <div className="sp-field">
        <span className="sp-field__label">Joining</span>
        <Segmented label="Joining" value={joinMode} options={JOIN_MODES} onChange={setJoinMode} />
      </div>

      <Field label="Description (optional)">
        <textarea className="sp-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </Field>

      {error && (
        <p className="sp-banner sp-banner--danger" role="alert">
          {error}
        </p>
      )}
      <div className="sp-form__footer">
        <Button type="submit" size="lg" loading={busy}>
          Create Spark
        </Button>
      </div>
    </form>
  );
}
