import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CATEGORY_LABELS, formatStart } from '../format';

interface Detail {
  id: string; title: string; description: string; category: string; areaLabel: string;
  startsAt: string; endsAt: string; capacity: number; joinMode: 'instant' | 'approval';
  joinedCount: number; hostId: string; hostName: string | null; status: string;
  myStatus: string | null; venueText?: string; exactLat?: number; exactLng?: number;
  members?: { userId: string; displayName: string | null; status: string }[];
}

export function SparkDetail() {
  const { id } = useParams();
  const [s, setS] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [venue, setVenue] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api<Detail>(`/sparks/${id}`);
      setS(d);
      setVenue(d.venueText ?? '');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this Spark');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function act(path: string, method = 'POST', body: unknown = {}) {
    setError('');
    setNotice('');
    try {
      await api(`/sparks/${id}${path}`, { method, body });
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
    }
  }

  async function report(targetType: 'spark' | 'user', targetId: string) {
    const reason = window.prompt('What is wrong?');
    if (!reason) return;
    try {
      await api('/reports', { body: { targetType, targetId, reason } });
      setNotice('Thanks, we will review this.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the report');
    }
  }

  if (error && !s) return <p className="error" role="alert">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const isHost = s.myStatus === 'host';
  const open = s.status === 'active' && new Date(s.endsAt) > new Date();
  const full = s.joinedCount >= s.capacity;

  return (
    <>
      <span className="chip">{CATEGORY_LABELS[s.category]}</span>
      <h1>{s.title}</h1>
      <p className="muted">
        {formatStart(s.startsAt)} · {s.areaLabel} · hosted by {s.hostName ?? 'a neighbour'}
      </p>
      {s.status === 'cancelled' && <p className="error">This Spark was cancelled.</p>}
      {s.description && <p>{s.description}</p>}
      <p>{s.joinedCount}/{s.capacity} joined{full && ' · Full'}</p>

      {s.venueText ? (
        <div className="card" data-testid="venue">
          <strong>Venue</strong>
          <div>{s.venueText}</div>
          {s.exactLat !== undefined && (
            <a href={`https://www.openstreetmap.org/?mlat=${s.exactLat}&mlon=${s.exactLng}#map=17/${s.exactLat}/${s.exactLng}`} target="_blank" rel="noreferrer">
              Open on map
            </a>
          )}
        </div>
      ) : (
        <p className="muted">The exact venue is shared once you join.</p>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      {open && !isHost && (
        <div className="row">
          {(s.myStatus === null || s.myStatus === 'left') && (
            <button onClick={() => act('/join')} disabled={full && s.joinMode === 'instant'}>
              {s.joinMode === 'approval' ? 'Request to join' : full ? 'Spark is full' : 'Join Spark'}
            </button>
          )}
          {s.myStatus === 'requested' && <span className="chip">Request sent</span>}
          {(s.myStatus === 'joined' || s.myStatus === 'requested') && (
            <button className="secondary" onClick={() => act('/leave')}>
              {s.myStatus === 'joined' ? 'Leave' : 'Withdraw request'}
            </button>
          )}
          {s.myStatus === 'declined' && <span className="muted">Your request was declined.</span>}
          {s.myStatus === 'removed' && <span className="muted">You were removed from this Spark.</span>}
        </div>
      )}

      {isHost && open && (
        <section>
          <h2>Manage</h2>
          {editing ? (
            <div>
              <label>Exact venue<input value={venue} onChange={(e) => setVenue(e.target.value)} /></label>
              <div className="row">
                <button onClick={async () => { await act('', 'PATCH', { venueText: venue }); setEditing(false); }}>Save</button>
                <button className="secondary" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="row">
              <button className="secondary" onClick={() => setEditing(true)}>Edit venue</button>
              <button className="danger" onClick={() => window.confirm('Cancel this Spark and notify everyone?') && act('/cancel')}>
                Cancel Spark
              </button>
            </div>
          )}
          <h3>People</h3>
          {s.members?.map((m) => (
            <div className="card" key={m.userId}>
              <div className="row">
                <strong>{m.displayName ?? 'Someone'}</strong>
                <span className="chip">{m.status}</span>
                {m.userId !== s.hostId && m.status === 'requested' && (
                  <>
                    <button onClick={() => act(`/requests/${m.userId}/accept`)}>Accept</button>
                    <button className="secondary" onClick={() => act(`/requests/${m.userId}/decline`)}>Decline</button>
                  </>
                )}
                {m.userId !== s.hostId && m.status === 'joined' && (
                  <button className="secondary" onClick={() => act(`/members/${m.userId}`, 'DELETE', undefined)}>Remove</button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {!isHost && (
        <div className="row" style={{ marginTop: 24 }}>
          <button className="secondary" onClick={() => report('spark', s.id)}>Report</button>
          <button className="secondary" onClick={async () => {
            if (!window.confirm('Block this host? You will no longer see their Sparks.')) return;
            await api('/blocks', { body: { userId: s.hostId } });
            setNotice('Host blocked.');
          }}>Block host</button>
        </div>
      )}
    </>
  );
}
