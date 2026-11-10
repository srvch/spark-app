import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { CATEGORY_LABELS, formatStart, isHostPanelOpen, isJoinOpen } from '../format';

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

  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    try {
      const d = await api<Detail>(`/sparks/${id}`);
      if (!isCurrent()) return;
      setS(d);
      setVenue(d.venueText ?? '');
      setError('');
    } catch (e) {
      if (!isCurrent()) return;
      setError(e instanceof ApiError ? e.message : 'Could not load this Spark');
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setS(null);
    setError('');
    setNotice('');
    setEditing(false);
    setBlocked(false);
    void load(() => !cancelled);
    return () => { cancelled = true; };
  }, [load]);

  async function act(path: string, method = 'POST', body: unknown = {}): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/sparks/${id}${path}`, { method, body });
      await load();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function blockHost(hostId: string) {
    if (busy || !window.confirm('Block this host? You will no longer see their Sparks.')) return;
    setBusy(true);
    try {
      await api('/blocks', { body: { userId: hostId } });
      setBlocked(true);
      setNotice('Host blocked.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not block this host');
    } finally {
      setBusy(false);
    }
  }

  async function report(targetType: 'spark' | 'user', targetId: string) {
    const reason = window.prompt('What is wrong?');
    if (!reason || busy) return;
    setBusy(true);
    try {
      await api('/reports', { body: { targetType, targetId, reason } });
      setNotice('Thanks, we will review this.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the report');
    } finally {
      setBusy(false);
    }
  }

  if (error && !s) return <p className="error" role="alert">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const isHost = s.myStatus === 'host';
  const joinOpen = isJoinOpen(s);
  const panelOpen = isHostPanelOpen(s);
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

      {panelOpen && !isHost && (
        <div className="row">
          {(s.myStatus === null || s.myStatus === 'left') && !joinOpen && (
            <span className="muted">Joining has closed for this Spark.</span>
          )}
          {(s.myStatus === null || s.myStatus === 'left') && joinOpen && (
            <button onClick={() => act('/join')} disabled={busy || (full && s.joinMode === 'instant')}>
              {s.joinMode === 'approval' ? 'Request to join' : full ? 'Spark is full' : 'Join Spark'}
            </button>
          )}
          {s.myStatus === 'requested' && <span className="chip">Request sent</span>}
          {(s.myStatus === 'joined' || s.myStatus === 'requested') && (
            <button className="secondary" disabled={busy} onClick={() => act('/leave')}>
              {s.myStatus === 'joined' ? 'Leave' : 'Withdraw request'}
            </button>
          )}
          {s.myStatus === 'declined' && <span className="muted">Your request was declined.</span>}
          {s.myStatus === 'removed' && <span className="muted">You were removed from this Spark.</span>}
        </div>
      )}

      {isHost && panelOpen && (
        <section>
          <h2>Manage</h2>
          {editing ? (
            <div>
              <label>Exact venue<input value={venue} onChange={(e) => setVenue(e.target.value)} /></label>
              <div className="row">
                <button disabled={busy} onClick={async () => { if (await act('', 'PATCH', { venueText: venue })) setEditing(false); }}>Save</button>
                <button className="secondary" onClick={() => setEditing(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="row">
              <button className="secondary" onClick={() => setEditing(true)}>Edit venue</button>
              <button className="danger" disabled={busy} onClick={() => window.confirm('Cancel this Spark and notify everyone?') && act('/cancel')}>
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
                    <button disabled={busy} onClick={() => act(`/requests/${m.userId}/accept`)}>Accept</button>
                    <button className="secondary" disabled={busy} onClick={() => act(`/requests/${m.userId}/decline`)}>Decline</button>
                  </>
                )}
                {m.userId !== s.hostId && m.status === 'joined' && (
                  <button className="secondary" disabled={busy} onClick={() => act(`/members/${m.userId}`, 'DELETE', undefined)}>Remove</button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {!isHost && (
        <div className="row" style={{ marginTop: 24 }}>
          <button className="secondary" disabled={busy} onClick={() => report('spark', s.id)}>Report</button>
          {!blocked && (
            <button className="secondary" disabled={busy} onClick={() => blockHost(s.hostId)}>Block host</button>
          )}
        </div>
      )}
    </>
  );
}
