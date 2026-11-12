import { useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Button, Field, PillSelect, Segmented } from '../../design';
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

/** The whole Create screen, top to bottom: a hero that follows the form, then the questions in order, and a summary bar with the button. */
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

  const meta = CATEGORY_META[category];
  const heading = title.trim() || `${meta.label} Spark`;
  const summary = [meta.label, `${durationMin} min`, `${capacity} spots`, repeat === 'week' ? 'Weekly' : null].filter(Boolean).join(' · ');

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
    <form className="cs" onSubmit={submit} style={{ '--cat': `var(${meta.cssVar})` } as CSSProperties}>
      <section className="cs-hero" aria-label="Preview">
        <img className="cs-hero__art" src={CATEGORY_IMAGE[category]} alt="" width={112} height={112} />
        <span className="cs-hero__kicker">New {meta.label} Spark</span>
        <p className="cs-hero__title">{heading}</p>
        <span className="cs-hero__summary">{summary}</span>
      </section>

      <div className="cs-sheet">
      <label className="cs-title">
        <span className="sp-sr-only">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Name your Spark" />
      </label>

      <section className="cs-block">
        <h2 className="cs-block__title">Category</h2>
        <div className="cs-cats" role="group" aria-label="Category">
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              type="button"
              className="cs-cat"
              style={{ '--cat': `var(${CATEGORY_META[c].cssVar})` } as CSSProperties}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              <img src={CATEGORY_IMAGE[c]} alt="" width={60} height={60} />
              <span>{CATEGORY_META[c].label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="cs-card">
        <h2 className="cs-card__title">Where</h2>
        <PlacePicker value={place} onChange={setPlace} />
        <Field label="Exact venue" hint="Shown only to people who join">
          <input className="sp-input" value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={200} required placeholder="Table by the window, Blue Tokai" />
        </Field>
      </section>

      <section className="cs-card">
        <h2 className="cs-card__title">When and how many</h2>
        <div className="cs-row">
          <Field label="Starts at" hint="Your local time">
            <input className="sp-input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
          </Field>
          <Field label="Max people" hint="Including you">
            <input className="sp-input" type="number" min={2} max={20} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
          </Field>
        </div>
        <div className="cs-field">
          <span className="cs-field__label">Duration</span>
          <Segmented label="Duration" value={durationMin} options={DURATIONS} onChange={setDurationMin} />
        </div>
      </section>

      <section className="cs-card">
        <h2 className="cs-card__title">Rules</h2>
        <div className="cs-field">
          <span className="cs-field__label">Repeat</span>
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
              <p className="cs-note">Each week is created a week ahead. People who came last time get a note to join.</p>
            </>
          )}
        </div>
        <div className="cs-field">
          <span className="cs-field__label">Level</span>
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
        </div>
        <div className="cs-field">
          <span className="cs-field__label">Who can join</span>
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
        <div className="cs-field">
          <span className="cs-field__label">Joining</span>
          <Segmented label="Joining" value={joinMode} options={JOIN_MODES} onChange={setJoinMode} />
        </div>
      </section>

      <section className="cs-card">
        <Field label="Description (optional)">
          <textarea className="sp-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </Field>
      </section>

      </div>

      {error && (
        <p className="sp-banner sp-banner--danger" role="alert">
          {error}
        </p>
      )}

      <footer className="cs-bar">
        <span className="cs-bar__summary">
          <strong>{heading}</strong>
          <span>{summary}</span>
        </span>
        <Button type="submit" size="lg" loading={busy}>
          Create Spark
        </Button>
      </footer>
    </form>
  );
}
