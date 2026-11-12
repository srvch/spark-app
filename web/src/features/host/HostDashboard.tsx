import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Badge, CapacityBar, Icon, LinkButton } from '../../design';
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

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="sp-host__tile">
      <span className="sp-host__tileLabel">{label}</span>
      <strong className="sp-host__tileValue">{value}</strong>
      {hint && <span className="sp-host__tileHint">{hint}</span>}
    </div>
  );
}

/** Attendance for one past week: a bar for who joined, filled to the share that checked in. */
function WeekBar({ joined, checkedIn, label }: { joined: number; checkedIn: number; label: string }) {
  const height = Math.max(8, Math.min(100, joined * 12));
  const fill = joined === 0 ? 0 : Math.round((checkedIn / joined) * 100);
  return (
    <li className="sp-host__week" aria-label={`${label}: ${checkedIn} of ${joined} checked in`}>
      <div className="sp-host__weekBar" style={{ height }}>
        <div className="sp-host__weekFill" style={{ height: `${fill}%` }} />
      </div>
      <span className="sp-host__weekDay">{label}</span>
      <span className="sp-host__weekNum">{checkedIn}/{joined}</span>
    </li>
  );
}

/** One screen for a host: totals, each upcoming Spark's places, requests, waitlist and check-ins, and each repeating Spark's attendance. */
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

  const totals = data.upcoming.reduce(
    (t, s) => ({ joined: t.joined + s.joined, requested: t.requested + s.requested, waiting: t.waiting + s.waiting, checkedIn: t.checkedIn + s.checkedIn }),
    { joined: 0, requested: 0, waiting: 0, checkedIn: 0 },
  );

  return (
    <section className="sp-host">
      <header className="sp-host__head">
        <span className="sp-eyebrow sp-eyebrow--live">Hosting</span>
        <h1 className="sp-title">Your dashboard</h1>
        <p className="sp-pagehead__sub">Who is coming, who is waiting, and who showed up.</p>
      </header>

      <div className="sp-host__tiles">
        <Tile label="Upcoming" value={data.upcoming.length} hint={data.upcoming.length === 1 ? 'Spark' : 'Sparks'} />
        <Tile label="Going" value={totals.joined} hint="people joined" />
        <Tile label="Requests" value={totals.requested} hint="waiting for you" />
        <Tile label="Waitlist" value={totals.waiting} hint="queued" />
      </div>

      <h2 className="sp-section-title">Upcoming</h2>
      {data.upcoming.length === 0 ? (
        <div className="sp-host__empty">
          <Icon name="compass" size={26} />
          <p>Nothing scheduled yet.</p>
          <LinkButton to="/create" icon="plus" size="sm">Create a Spark</LinkButton>
        </div>
      ) : (
        <ul className="sp-host__list">
          {data.upcoming.map((s) => {
            const full = s.joined >= s.capacity;
            return (
              <li key={s.id} className="sp-host__card">
                <div className="sp-host__cardHead">
                  <div>
                    <Link to={`/sparks/${s.id}`} className="sp-host__title">{s.title}</Link>
                    <span className="sp-muted sp-host__when">{formatStart(s.startsAt)}</span>
                  </div>
                  {full && <Badge tone="ok">Full</Badge>}
                </div>
                <CapacityBar joined={s.joined} capacity={s.capacity} />
                <div className="sp-host__badges">
                  {s.requested > 0 && <Badge tone="info" icon="clock">{s.requested} requested</Badge>}
                  {s.waiting > 0 && <Badge tone="soon">{s.waiting} waiting</Badge>}
                  <Badge tone={s.checkedIn > 0 ? 'ok' : 'muted'}>{s.checkedIn} checked in</Badge>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="sp-section-title">Repeating Sparks</h2>
      {data.series.length === 0 ? (
        <div className="sp-host__empty">
          <Icon name="calendar" size={26} />
          <p>No weekly Sparks yet. Pick “Every week” when you create one.</p>
          <LinkButton to="/create" icon="plus" size="sm" variant="secondary">Create a weekly Spark</LinkButton>
        </div>
      ) : (
        data.series.map((se) => {
          const going = se.occurrences.reduce((n, o) => n + o.joined, 0);
          const showed = se.occurrences.reduce((n, o) => n + o.checkedIn, 0);
          const rate = pct(showed, going);
          return (
            <div key={se.id} className="sp-host__series">
              <div className="sp-host__seriesHead">
                <div>
                  <strong className="sp-host__seriesTitle">{se.title}</strong>
                  <span className="sp-muted sp-host__when">
                    {se.active ? (se.remaining === null ? 'Repeats until you stop' : `${se.remaining} more to come`) : 'Finished'}
                  </span>
                </div>
                {se.occurrences.length > 0 && (
                  <div className="sp-host__rate" aria-label={`${rate}% attendance`}>
                    <strong>{rate}%</strong>
                    <span>showed up</span>
                  </div>
                )}
              </div>
              {se.occurrences.length === 0 ? (
                <p className="sp-muted">No finished weeks yet.</p>
              ) : (
                <ul className="sp-host__weeks" aria-label={`Attendance for ${se.title}`}>
                  {[...se.occurrences].reverse().map((o) => (
                    <WeekBar
                      key={o.id}
                      joined={o.joined}
                      checkedIn={o.checkedIn}
                      label={new Date(o.startsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    />
                  ))}
                </ul>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
