import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../auth';
import { Button, Field, Icon, PillSelect, Segmented, Toggle } from '../../design';
import { categoryMeta, type Category } from '../../lib/categories';
import { useFollows } from '../trust/useFollows';
import { maskPhone } from '../../format';
import { useColorScheme } from '../../lib/media';
import { enablePush, prefetchPushKey, pushStatus, pushSupported, type PushStatus } from '../../push';
import { setThemeWithWipe } from '../../lib/theme';
import { Onboarding } from '../onboarding/Onboarding';
import { FeedbackDialog, type FeedbackKind } from '../feedback/FeedbackDialog';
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
  const [prefs, setPrefs] = useState({ notifyReminders: user?.notifyReminders ?? true, notifyChat: user?.notifyChat ?? true, notifyFollows: user?.notifyFollows ?? true, quietHours: user?.quietHours ?? true });
  const [prefError, setPrefError] = useState('');
  const [push, setPush] = useState<PushStatus | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState('');
  const [tour, setTour] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackKind | null>(null);
  const follows = useFollows();
  const [bioDraft, setBioDraft] = useState(user?.bio ?? '');
  const [bioBusy, setBioBusy] = useState(false);
  const [bioError, setBioError] = useState('');
  const [bioSaved, setBioSaved] = useState(false);

  useEffect(() => {
    setPrefs({ notifyReminders: user?.notifyReminders ?? true, notifyChat: user?.notifyChat ?? true, notifyFollows: user?.notifyFollows ?? true, quietHours: user?.quietHours ?? true });
  }, [user?.notifyReminders, user?.notifyChat, user?.notifyFollows, user?.quietHours]);

  useEffect(() => {
    setBioDraft(user?.bio ?? '');
  }, [user?.bio]);

  useEffect(() => {
    let cancelled = false;
    if (pushSupported()) prefetchPushKey().catch(() => {}); // iOS wants the key ready before the tap
    pushStatus().then((st) => !cancelled && setPush(st));
    return () => {
      cancelled = true;
    };
  }, []);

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

  async function saveBio(e: FormEvent) {
    e.preventDefault();
    if (bioBusy) return;
    setBioBusy(true);
    setBioError('');
    setBioSaved(false);
    try {
      await api('/me', { method: 'PATCH', body: { bio: bioDraft.trim() } });
      await refresh();
      setBioSaved(true);
    } catch (err) {
      setBioError(err instanceof ApiError ? err.message : 'Could not save your bio');
    } finally {
      setBioBusy(false);
    }
  }

  async function setPref(key: 'notifyReminders' | 'notifyChat' | 'notifyFollows' | 'quietHours', value: boolean) {
    setPrefError('');
    const before = prefs;
    setPrefs({ ...prefs, [key]: value }); // show it at once; put it back if saving fails
    try {
      // Quiet hours follow the clock of this device, so the time zone is sent with the switch.
      const body = key === 'quietHours' ? { quietHours: value, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : { [key]: value };
      await api('/me', { method: 'PATCH', body });
      await refresh();
    } catch {
      setPrefs(before);
      setPrefError('Could not save that setting. Try again.');
    }
  }

  async function turnOnPush() {
    setPushBusy(true);
    setPushNote('');
    try {
      const r = await enablePush();
      if (r === 'enabled' || r === 'denied' || r === 'unsupported') setPush(r);
      else setPushNote("Notifications aren't available right now.");
    } catch {
      setPushNote('Could not turn on notifications. Please try again.');
    } finally {
      setPushBusy(false);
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

      <form className="sp-profile__card" onSubmit={saveBio}>
        <span className="sp-eyebrow">About you</span>
        <label className="sp-field">
          <span className="sp-field__label">Short bio</span>
          <textarea className="sp-input" rows={3} maxLength={160} value={bioDraft} onChange={(e) => setBioDraft(e.target.value)} placeholder="Badminton on weekends, all levels welcome" />
          <span className="sp-field__hint">{bioDraft.length}/160 · shown on your profile page to people you meet</span>
        </label>
        {bioError && <p className="sp-banner sp-banner--danger" role="alert">{bioError}</p>}
        {bioSaved && <p className="sp-muted" role="status">Saved.</p>}
        <Button type="submit" variant="secondary" size="sm" loading={bioBusy}>Save bio</Button>
      </form>

      <div className="sp-profile__card">
        <span className="sp-eyebrow">Following</span>
        {follows.error && <p className="sp-banner sp-banner--danger" role="alert">{follows.error}</p>}
        {follows.items.length === 0 ? (
          <p className="sp-muted">You are not following anyone yet. Follow a host from their profile, or a category from Browse.</p>
        ) : (
          <ul className="sp-profile__follows">
            {follows.items.map((f) => (
              <li key={`${f.kind}:${f.target}`}>
                <span>
                  {f.kind === 'host' ? (
                    <Link to={`/people/${f.target}`}>{f.label ?? 'A host'}</Link>
                  ) : (
                    <>{categoryMeta(f.target as Category).label} nearby</>
                  )}
                </span>
                <Button variant="ghost" size="sm" onClick={() => void follows.unfollow(f.kind, f.target)}>Unfollow</Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="sp-profile__card">
        <span className="sp-eyebrow">Notifications</span>
        <Toggle label="Reminders before Sparks start" hint="1 hour and 15 minutes before" checked={prefs.notifyReminders} onChange={(v) => void setPref('notifyReminders', v)} />
        <Toggle label="Messages in Spark chats" hint="At most one alert per Spark every 10 minutes" checked={prefs.notifyChat} onChange={(v) => void setPref('notifyChat', v)} />
        <Toggle label="Quiet hours" hint="No pushes from 10 pm to 7 am. Messages still wait in your Inbox" checked={prefs.quietHours} onChange={(v) => void setPref('quietHours', v)} />
        <Toggle label="New Sparks from people and categories you follow" hint="Only from hosts you follow, or categories near where you follow them" checked={prefs.notifyFollows} onChange={(v) => void setPref('notifyFollows', v)} />
        {prefError && (
          <p className="sp-banner sp-banner--danger" role="alert">
            {prefError}
          </p>
        )}
        {push === 'enabled' && <p className="sp-muted">Notifications are on for this device.</p>}
        {push === 'denied' && <p className="sp-muted">Notifications are blocked in your browser settings. Allow them there to get reminders.</p>}
        {push === 'unsupported' && (
          <p className="sp-muted">To get reminders on iPhone, add Spark to your Home Screen (Share → Add to Home Screen) and open it from there.</p>
        )}
        {push === 'off' && (
          <>
            <p className="sp-muted">Notifications aren't on for this device yet.</p>
            <Button variant="secondary" size="sm" loading={pushBusy} onClick={() => void turnOnPush()}>
              Turn on notifications
            </Button>
          </>
        )}
        {pushNote && <p className="sp-muted">{pushNote}</p>}
      </div>

      <div className="sp-profile__card">
        <span className="sp-eyebrow">Help us improve</span>
        <div className="sp-profile__feedback">
          <Button variant="secondary" size="sm" onClick={() => setFeedback('feature')}>Request a feature</Button>
          <Button variant="secondary" size="sm" onClick={() => setFeedback('bug')}>Report a bug</Button>
        </div>
      </div>
      <FeedbackDialog kind={feedback ?? 'feature'} open={feedback !== null} onOpenChange={(o) => !o && setFeedback(null)} />

      <nav className="sp-profile__links" aria-label="Account">
        <Link to="/host" className="sp-profile__row">Host dashboard</Link>
        <Link to="/inbox" className="sp-profile__row">
          <Icon name="bell" size={18} />
          <span>Inbox</span>
          <Icon name="chevron-left" size={16} />
        </Link>
        <button type="button" className="sp-profile__row" onClick={() => setTour(true)}>
          <Icon name="compass" size={18} />
          <span>How Spark works</span>
          <Icon name="chevron-left" size={16} />
        </button>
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
      {tour && <Onboarding onFinish={() => setTour(false)} />}

      <Button variant="danger" onClick={() => void signOut()}>
        {user.isGuest ? 'Leave guest session' : 'Sign out'}
      </Button>
    </section>
  );
}
