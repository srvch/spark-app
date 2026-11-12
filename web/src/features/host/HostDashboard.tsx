import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Badge } from '../../design';
import { formatStart } from '../../format';
import './host.css';

export interface HostedSpark {
  id: string;
  title: string;
  startsAt: string;
  capacity: number;
  joined: number;
  requested: number;
  waiting: number;
  checkedIn: number;
}

export interface HostSeries {
  id: string;
  title: string;
  active: boolean;
  remaining: number | null;
  occurrences: { id: string; startsAt: string; joined: number; checkedIn: number }[];
}

export interface Dashboard {
  upcoming: HostedSpark[];
  series: HostSeries[];
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="sp-host__stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

/** One screen for a host: upcoming Sparks with requests, waitlist and check-ins, and each repeating Spark's history. */
export function HostDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Dashboard>('/me/hosting')
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your dashboard'));
  }, []);

  if (error) return <section className="sp-host"><p className="sp-banner sp-banner--danger" role="alert">{error}</p></section>;
  if (!data) return <section className="sp-host"><p className="sp-muted">Loading…</p></section>;

  return (
    <section className="sp-host">
      <header className="sp-pagehead">
        <span className="sp-eyebrow">Hosting</span>
        <h1 className="sp-title">Your dashboard</h1>
        <p className="sp-pagehead__sub">Upcoming Sparks, requests, the waitlist and who checked in.</p>
      </header>

      <h2 className="sp-section-title">Upcoming</h2>
      {data.upcoming.length === 0 ? (
        <p className="sp-muted">Nothing scheduled. <Link to="/create">Create a Spark</Link></p>
      ) : (
        <ul className="sp-host__list">
          {data.upcoming.map((s) => (
            <li key={s.id} className="sp-host__card">
              <Link to={`/sparks/${s.id}`} className="sp-host__title">{s.title}</Link>
              <span className="sp-muted">{formatStart(s.startsAt)}</span>
              <div className="sp-host__stats">
                <Stat label="Joined" value={`${s.joined}/${s.capacity}`} />
                <Stat label="Requests" value={s.requested} />
                <Stat label="Waitlist" value={s.waiting} />
                <Stat label="Checked in" value={s.checkedIn} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 className="sp-section-title">Repeating Sparks</h2>
      {data.series.length === 0 ? (
        <p className="sp-muted">No weekly Sparks yet. Set one up from Create with “Every week”.</p>
      ) : (
        data.series.map((se) => (
          <div key={se.id} className="sp-host__series">
            <div className="sp-host__seriesHead">
              <strong>{se.title}</strong>
              <Badge tone={se.active ? 'info' : 'muted'}>
                {se.active ? (se.remaining === null ? 'Until I stop' : `${se.remaining} more`) : 'Ended'}
              </Badge>
            </div>
            {se.occurrences.length === 0 ? (
              <p className="sp-muted">No finished weeks yet.</p>
            ) : (
              <ul className="sp-host__history" aria-label={`Attendance for ${se.title}`}>
                {se.occurrences.map((o) => (
                  <li key={o.id}>
                    <span>{new Date(o.startsAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    <span>{o.checkedIn} of {o.joined} checked in</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}
    </section>
  );
}
