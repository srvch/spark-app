import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { Button, Icon, Skeleton } from '../../design';
import './inbox.css';
import { enablePush, prefetchPushKey, pushSupported } from '../../push';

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
    <section className="sp-inbox">
      <header className="sp-pagehead">
        <span className="sp-eyebrow">Updates</span>
        <h1 className="sp-inbox__title sp-title">Inbox</h1>
        <p className="sp-pagehead__sub">News about the Sparks you host or join.</p>
      </header>
      <div className="sp-inbox__push">
        {pushState === 'enabled' ? (
          <p className="sp-muted" role="status">Notifications are on.</p>
        ) : !pushSupported() || pushState === 'unsupported' ? (
          <p className="sp-muted">{INSTALL_HINT}</p>
        ) : (
          <>
            <Button variant="secondary" size="sm" loading={pushBusy} onClick={enable}>Enable notifications</Button>
            {pushState === 'denied' && <span className="sp-muted"> Notifications are blocked in your browser settings.</span>}
            {pushState === 'unavailable' && <span className="sp-muted"> Notifications aren't available right now.</span>}
            {pushState === 'failed' && <span className="sp-banner sp-banner--danger" role="alert"> Could not turn on notifications. Please try again.</span>}
          </>
        )}
      </div>
      {error && <p className="sp-banner sp-banner--danger" role="alert">{error}</p>}
      {!items && !error && <Skeleton height={56} />}
      {items && items.length === 0 && (
        <p className="sp-state sp-muted"><Icon name="bell" size={20} /> No notifications yet.</p>
      )}
      <ul className="sp-inbox__list">
        {items?.map((n) => {
          const body = (
            <>
              <strong>{n.title}</strong>
              <span className="sp-muted">{new Date(n.createdAt).toLocaleString('en-IN')}</span>
            </>
          );
          return (
            <li key={n.id}>
              {n.sparkId ? (
                <Link className="sp-inbox__item" to={`/sparks/${n.sparkId}`} aria-label={n.title}>{body}</Link>
              ) : (
                <div className="sp-inbox__item">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
