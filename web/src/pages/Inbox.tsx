import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { enablePush, prefetchPushKey, pushSupported } from '../push';

interface Item { id: string; type: string; title: string; sparkId: string | null; read: boolean; createdAt: string }

const INSTALL_HINT = 'To get notifications on iPhone, add Spark to your Home Screen (Share → Add to Home Screen) and open it from there.';

export function Inbox() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [pushState, setPushState] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  async function enable() {
    setPushBusy(true);
    try {
      setPushState(await enablePush());
    } catch {
      setPushState('failed');
    } finally {
      setPushBusy(false);
    }
  }

  useEffect(() => {
    if (pushSupported()) prefetchPushKey().catch(() => {});
  }, []);

  useEffect(() => {
    api<{ items: Item[] }>('/notifications')
      .then((r) => {
        setItems(r.items);
        // Mark-read is best-effort: a failure must not alarm the user about a list that loaded.
        api('/notifications/read', { body: {} }).catch(() => {});
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <h1>Inbox</h1>
      {pushState === 'enabled' ? (
        <p className="muted" role="status">Notifications are on.</p>
      ) : !pushSupported() || pushState === 'unsupported' ? (
        <p className="muted">{INSTALL_HINT}</p>
      ) : (
        <p>
          <button className="secondary" disabled={pushBusy} onClick={enable}>Enable notifications</button>
          {pushState === 'denied' && <span className="muted"> Notifications are blocked in your browser settings.</span>}
          {pushState === 'unavailable' && <span className="muted"> Notifications aren't available right now.</span>}
          {pushState === 'failed' && <span className="error" role="alert"> Could not turn on notifications. Please try again.</span>}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {items && items.length === 0 && <p className="muted">No notifications yet.</p>}
      {items?.map((n) => {
        const body = (
          <>
            <strong>{n.title}</strong>
            <div className="muted">{new Date(n.createdAt).toLocaleString('en-IN')}</div>
          </>
        );
        return n.sparkId ? (
          <Link key={n.id} className="card" to={`/sparks/${n.sparkId}`} aria-label={n.title}>{body}</Link>
        ) : (
          <div key={n.id} className="card">{body}</div>
        );
      })}
    </>
  );
}
