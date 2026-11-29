import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Badge, Button } from '../../design';
import { useAuth } from '../../auth';
import { formatStart } from '../../format';
import { reliabilityLine, type Reliability } from '../../lib/reliability';
import { ReportDialog, type ReportTarget } from './ReportDialog';
import './trust.css';

export interface PublicProfile {
  id: string;
  displayName: string | null;
  bio: string;
  verified: boolean;
  joinedAt: string;
  hostedCount: number;
  attendedCount: number;
  reliability?: Reliability;
  followerCount: number;
  iFollow: boolean;
  upcoming: { id: string; title: string; startsAt: string; endsAt: string; areaLabel: string }[];
}

/** A host or member's public page: trust signals only, never the phone number. */
export function ProfilePage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (user?.userId === id) {
      navigate('/profile', { replace: true });
      return;
    }
    api<PublicProfile>(`/users/${id}`)
      .then(setProfile)
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? 'This person is not available.' : 'Could not load this profile.'));
  }, [id, user?.userId, navigate]);

  async function toggleFollow() {
    if (!profile) return;
    const next = !profile.iFollow;
    setProfile({ ...profile, iFollow: next, followerCount: profile.followerCount + (next ? 1 : -1) });
    try {
      if (next) await api('/follows', { body: { kind: 'host', target: profile.id } });
      else await api(`/follows/host/${profile.id}`, { method: 'DELETE' });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update following');
      setProfile(profile); // roll back
    }
  }

  if (error) return <section className="sp-profile"><p className="sp-banner sp-banner--danger" role="alert">{error}</p></section>;
  if (!profile) return <section className="sp-profile"><p className="sp-muted">Loading…</p></section>;

  const name = profile.displayName ?? 'Neighbour';
  return (
    <section className="sp-profile">
      <header className="sp-profile__head">
        <span className="sp-profile__avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
        <div>
          <h1 className="sp-title">{name}</h1>
          <p className="sp-muted">
            {profile.verified ? <Badge tone="ok">Verified phone</Badge> : <Badge tone="muted">Guest</Badge>}{' '}
            Joined {new Date(profile.joinedAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
          </p>
        </div>
      </header>
      {profile.bio && <p className="sp-profile__bio">{profile.bio}</p>}
      <dl className="sp-profile__stats">
        <div><dt>Hosted</dt><dd>{profile.hostedCount}</dd></div>
        <div><dt>Attended</dt><dd>{profile.attendedCount}</dd></div>
        <div><dt>Followers</dt><dd>{profile.followerCount}</dd></div>
      </dl>
      {reliabilityLine(profile.reliability) && <p className="sp-profile__reliability">{reliabilityLine(profile.reliability)}</p>}
      <div className="sp-profile__actions">
        <Button onClick={() => void toggleFollow()} variant={profile.iFollow ? 'secondary' : 'primary'}>
          {profile.iFollow ? 'Following' : 'Follow'}
        </Button>
        <Button variant="ghost" onClick={() => setReport({ targetType: 'user', targetId: profile.id, what: name })}>Report</Button>
      </div>
      {sent && <p className="sp-muted" role="status">Thanks. The team will look into it.</p>}
      <h2 className="sp-section-title">Upcoming</h2>
      {profile.upcoming.length === 0 ? (
        <p className="sp-muted">Nothing scheduled.</p>
      ) : (
        <ul className="sp-list">
          {profile.upcoming.map((s) => (
            <li key={s.id}>
              <Link className="sp-profile__spark" to={`/sparks/${s.id}`}>
                <strong>{s.title}</strong>
                <span className="sp-muted">{s.areaLabel} · {formatStart(s.startsAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ReportDialog target={report} onClose={() => setReport(null)} onSent={() => setSent(true)} />
    </section>
  );
}
