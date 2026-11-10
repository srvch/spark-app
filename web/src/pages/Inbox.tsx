import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { enablePush, pushSupported } from '../push';

interface Item { id: string; type: string; title: string; sparkId: string | null; read: boolean; createdAt: string }

export function Inbox() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [pushState, setPushState] = useState('');

  useEffect(() => {
    api<{ items: Item[] }>('/notifications')
      .then((r) => {
        setItems(r.items);
        return api('/notifications/read', { body: {} });
      })
      .catch((e) => setError(e.message));
  }, []);

  return (
    <>
      <h1>Inbox</h1>
      {pushSupported() && pushState !== 'enabled' && (
        <p>
          <button className="secondary" onClick={async () => setPushState(await enablePush())}>Enable notifications</button>
          {pushState === 'denied' && <span className="muted"> Notifications are blocked in your browser settings.</span>}
          {pushState === 'unsupported' && <span className="muted"> Install Spark to your home screen to enable notifications.</span>}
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
