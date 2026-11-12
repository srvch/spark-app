import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { Badge, Button } from '../../design';
import './admin.css';

type Preview =
  | { title: string; hostName: string | null; status: string }
  | { displayName: string | null; bio: string; suspended: boolean }
  | { body: string; sparkTitle: string; authorName: string | null; hidden: boolean }
  | null;

interface Report {
  id: string;
  targetType: 'spark' | 'user' | 'message';
  targetId: string;
  reason: string;
  reasonCode: string | null;
  reporterName: string | null;
  reportCount: number;
  preview: Preview;
  createdAt: string;
}

const ACTIONS: Record<Report['targetType'], { action: string; label: string }[]> = {
  spark: [{ action: 'cancel_spark', label: 'Cancel Spark' }],
  user: [
    { action: 'suspend_user', label: 'Suspend' },
    { action: 'unsuspend_user', label: 'Lift suspension' },
  ],
  message: [{ action: 'hide_message', label: 'Hide message' }],
};

const REASON_TEXT: Record<string, string> = { spam: 'Spam or scam', unsafe: 'Feels unsafe', harassment: 'Harassment or abuse', other: 'Something else' };

function previewLine(r: Report): string {
  const p = r.preview;
  if (!p) return 'This item no longer exists.';
  if (r.targetType === 'spark' && 'title' in p) return `${p.title} · hosted by ${p.hostName ?? 'someone'} · ${p.status}`;
  if (r.targetType === 'user' && 'displayName' in p) return `${p.displayName ?? 'Someone'}${p.suspended ? ' · suspended' : ''}${p.bio ? ` · “${p.bio}”` : ''}`;
  if (r.targetType === 'message' && 'body' in p) return p.hidden ? 'Message already hidden' : `“${p.body}” · ${p.authorName ?? 'someone'} in ${p.sparkTitle}`;
  return '';
}

export function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    api<Report[]>('/admin/reports').then(setReports).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>, done: string) {
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(done);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the report');
    }
  }

  return (
    <section className="sp-admin">
      <header className="sp-pagehead">
        <span className="sp-eyebrow">Moderation</span>
        <h1 className="sp-admin__title sp-title">Open reports</h1>
        <p className="sp-pagehead__sub">Reports waiting for a decision.</p>
      </header>
      {error && <p className="sp-banner sp-banner--danger" role="alert">{error}</p>}
      {notice && <p className="sp-muted" role="status">{notice}</p>}
      {reports.length === 0 && !error && <p className="sp-muted">Nothing to review.</p>}
      <ul className="sp-admin__list">
        {reports.map((r) => (
          <li className="sp-admin__card" key={r.id}>
            <div className="sp-admin__head">
              <Badge>{r.targetType}</Badge>
              {r.reportCount > 1 && <Badge tone="soon">{r.reportCount} reports</Badge>}
            </div>
            <p className="sp-admin__reason">{previewLine(r)}</p>
            <p className="sp-muted">
              {REASON_TEXT[r.reasonCode ?? 'other'] ?? 'Report'}
              {r.reason ? ` — “${r.reason}”` : ''} · by {r.reporterName ?? 'unknown'}
            </p>
            <div className="sp-admin__actions">
              {ACTIONS[r.targetType].map((a) => (
                <Button
                  key={a.action}
                  size="sm"
                  variant={a.action.startsWith('unsuspend') ? 'secondary' : 'danger'}
                  onClick={() => run(() => api(`/admin/reports/${r.id}/action`, { body: { action: a.action } }), `${a.label}: done`)}
                >
                  {a.label}
                </Button>
              ))}
              <Button size="sm" onClick={() => run(() => api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status: 'reviewed' } }), 'Marked reviewed')}>
                Mark reviewed
              </Button>
              <Button size="sm" variant="secondary" onClick={() => run(() => api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status: 'dismissed' } }), 'Dismissed')}>
                Dismiss
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
