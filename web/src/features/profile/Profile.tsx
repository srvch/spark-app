import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../auth';
import { Button, Field, Icon, PillSelect, Segmented } from '../../design';
import { maskPhone } from '../../format';
import { useColorScheme } from '../../lib/media';
import { setThemeWithWipe } from '../../lib/theme';
import { useBrowseOptional } from '../shell/ShellContext';
import { RADIUS_OPTIONS_KM } from '../sparks/useBrowseState';
import './profile.css';

interface Stats {
  hosted: number;
  joined: number;
  memberSince: string;
}

/** Reveal the new theme as a circle growing out of the option that was just pressed. */
function changeAppearance(next: 'light' | 'dark') {
  const el = document.activeElement;
  const origin =
    el instanceof HTMLElement && el !== document.body
      ? el.getBoundingClientRect()
      : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 };
  setThemeWithWipe(next, origin);
}

const APPEARANCE = [
  { value: 'light' as const, label: 'Light' },
  { value: 'dark' as const, label: 'Dark' },
];

export function Profile() {
  const { user, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const scheme = useColorScheme();
  const browse = useBrowseOptional();
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<Stats>('/me/stats')
      .then((s) => !cancelled && setStats(s))
      .catch(() => !cancelled && setStatsFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null;
  const name = user.displayName ?? '';

  function startEdit() {
    setDraft(name);
    setError('');
    setEditing(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const next = draft.trim();
    if (!next || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/me', { method: 'PATCH', body: { displayName: next } });
      await refresh();
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your name');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await logout();
    navigate('/login', { replace: true });
  }

  const since = stats ? new Date(stats.memberSince).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '–';

  return (
    <section className="sp-profile">
      <header className="sp-pagehead">
        <span className="sp-eyebrow">Account</span>
        <h1 className="sp-title">My Profile</h1>
        <p className="sp-pagehead__sub">Your name, your numbers and how Spark looks for you.</p>
      </header>

      <div className="sp-profile__id">
        <span className="sp-avatar" aria-hidden="true">
          {(name || '?').charAt(0).toUpperCase()}
        </span>
        {editing ? (
          <form className="sp-profile__edit" onSubmit={save}>
            <Field label="Display name" hint="Shown to people at your Sparks">
              <input className="sp-input" value={draft} maxLength={40} autoFocus onChange={(e) => setDraft(e.target.value)} />
            </Field>
            {error && (
              <p className="sp-banner sp-banner--danger" role="alert">
                {error}
              </p>
            )}
            <div className="sp-profile__actions">
              <Button type="submit" size="sm" loading={busy} disabled={!draft.trim()}>
                Save
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="sp-profile__who">
            <strong className="sp-profile__name">{name || 'Add your name'}</strong>
            <span className="sp-profile__phone">{user.phone ? maskPhone(user.phone) : 'Guest account'}</span>
            <Button variant="secondary" size="sm" onClick={startEdit} aria-label="Edit name">
              Edit name
            </Button>
          </div>
        )}
      </div>

      <div className="sp-profile__stats">
        <div className="sp-profile__stat">
          <strong>{stats ? stats.hosted : '–'}</strong>
          <span>Hosted</span>
        </div>
        <div className="sp-profile__stat">
          <strong>{stats ? stats.joined : '–'}</strong>
          <span>Joined</span>
        </div>
        <div className="sp-profile__stat">
          <strong>{since}</strong>
          <span>Member since</span>
        </div>
      </div>
      {statsFailed && <p className="sp-muted">Could not load your stats right now.</p>}

      <div className="sp-profile__card">
        <span className="sp-eyebrow">Preferences</span>
        <div className="sp-field">
          <span className="sp-field__label">Appearance</span>
          <Segmented label="Appearance" value={scheme} options={APPEARANCE} onChange={changeAppearance} />
        </div>
        {browse && (
          <PillSelect
            label="Default distance"
            value={browse.radiusKm}
            options={RADIUS_OPTIONS_KM.map((km) => ({ value: km, label: `${km} km` }))}
            onChange={browse.setRadiusKm}
          />
        )}
      </div>

      <nav className="sp-profile__links" aria-label="Account">
        <Link to="/inbox" className="sp-profile__row">
          <Icon name="bell" size={18} />
          <span>Notifications</span>
          <Icon name="chevron-left" size={16} />
        </Link>
        {user.isAdmin && (
          <Link to="/admin" className="sp-profile__row">
            <Icon name="shield" size={18} />
            <span>Moderation</span>
            <Icon name="chevron-left" size={16} />
          </Link>
        )}
      </nav>

      {user.isGuest && (
        <div className="sp-profile__guest">
          <p className="sp-muted">
            You're using Spark as a guest. If you sign out you can't get back into this account, so your hosted Sparks and joins stay behind. Sign in with your number to
            keep them on any device.
          </p>
          <Button onClick={() => void signOut()}>Sign in with your number</Button>
        </div>
      )}
      <Button variant="danger" onClick={() => void signOut()}>
        {user.isGuest ? 'Leave guest session' : 'Sign out'}
      </Button>
    </section>
  );
}
