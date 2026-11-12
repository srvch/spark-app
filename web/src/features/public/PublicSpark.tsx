import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../auth';
import { Button, CapacityBar, Icon, LinkButton, Skeleton } from '../../design';
import { formatStart } from '../../format';
import { categoryMeta } from '../../lib/categories';
import '../auth/login.css';
import { VenueCard } from '../sparks/VenueCard';
import './public.css';

/** What the public API returns: nothing a stranger should not see (no venue, no coordinates, no members). */
interface PublicSparkData {
  id: string;
  title: string;
  description: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinedCount: number;
  hostName: string | null;
  status: 'active' | 'ended';
}

type State = { kind: 'loading' } | { kind: 'ok'; spark: PublicSparkData } | { kind: 'missing' } | { kind: 'error' };

/** The page a shared link opens: readable without signing in. */
export function PublicSpark() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ kind: 'loading' });
    api<PublicSparkData>(`/public/sparks/${id}`)
      .then((spark) => !cancelled && setState({ kind: 'ok', spark }))
      .catch((e) => !cancelled && setState(e instanceof ApiError && e.status === 404 ? { kind: 'missing' } : { kind: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  function join() {
    if (user) navigate(`/sparks/${id}`);
    else navigate('/login', { state: { from: `/sparks/${id}` } });
  }

  return (
    <div className="sp-signin">
      <main className="sp-signin__card sp-public__card">
        <Link to="/" className="sp-public__brand" aria-label="Spark home">
          <span className="sp-logo" aria-hidden="true">
            <Icon name="bolt" size={18} strokeWidth={2} />
          </span>
          <span>Spark</span>
        </Link>

        {state.kind === 'loading' && (
          <p role="status" className="sp-muted">
            Loading…
            <Skeleton height={28} />
          </p>
        )}

        {(state.kind === 'missing' || state.kind === 'error') && (
          <div className="sp-public__gone">
            <h1 className="sp-title">{state.kind === 'missing' ? "This Spark isn't available" : 'Could not load this Spark'}</h1>
            <p className="sp-muted">
              {state.kind === 'missing' ? 'It may have been cancelled, or the link is wrong.' : 'Check your connection and try again.'}
            </p>
            <LinkButton to="/" variant="secondary">
              Explore Sparks near you
            </LinkButton>
          </div>
        )}

        {state.kind === 'ok' && <Details spark={state.spark} onJoin={join} />}
      </main>
    </div>
  );
}

function Details({ spark: s, onJoin }: { spark: PublicSparkData; onJoin: () => void }) {
  const meta = categoryMeta(s.category);
  const full = s.joinedCount >= s.capacity;
  return (
    <article className="sp-public__body">
      <span className="sp-eyebrow sp-public__cat">
        <Icon name={meta.icon} size={13} />
        {meta.label}
      </span>
      <h1 className="sp-title">{s.title}</h1>

      <ul className="sp-detail__facts">
        <li>
          <Icon name="clock" size={16} />
          <span>{formatStart(s.startsAt)}</span>
        </li>
        <li>
          <Icon name="map-pin" size={16} />
          <span>{s.areaLabel}</span>
        </li>
        <li>
          <Icon name="user" size={16} />
          <span>hosted by {s.hostName ?? 'a neighbour'}</span>
        </li>
      </ul>

      {s.description && <p className="sp-detail__desc">{s.description}</p>}
      <CapacityBar joined={s.joinedCount} capacity={s.capacity} />
      {s.status === 'active' && <VenueCard venueText={undefined} />}

      {s.status === 'ended' ? (
        <div className="sp-public__gone">
          <p role="status" className="sp-banner">
            This Spark has ended
          </p>
          <LinkButton to="/" variant="secondary">
            Explore Sparks near you
          </LinkButton>
        </div>
      ) : full ? (
        <>
          <Button size="lg" disabled>
            This Spark is full
          </Button>
          <LinkButton to="/" variant="secondary">
            Explore Sparks near you
          </LinkButton>
        </>
      ) : (
        <Button size="lg" onClick={onJoin}>
          Join Spark
        </Button>
      )}
    </article>
  );
}
