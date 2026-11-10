import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { Badge, Button } from '../../design';
import './admin.css';

interface Report { id: string; targetType: string; targetId: string; reason: string; reporterName: string | null; createdAt: string }

export function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<Report[]>('/admin/reports').then(setReports).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function resolve(id: string, status: 'reviewed' | 'dismissed') {
    setError('');
    try {
      await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status } });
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
      {reports.length === 0 && !error && <p className="sp-muted">Nothing to review.</p>}
      <ul className="sp-admin__list">
        {reports.map((r) => (
          <li className="sp-admin__card" key={r.id}>
            <div className="sp-admin__head">
              <Badge>{r.targetType}</Badge>
              <code>{r.targetId}</code>
            </div>
            <p className="sp-admin__reason">{r.reason}</p>
            <p className="sp-muted">Reported by {r.reporterName ?? 'unknown'}</p>
            <div className="sp-admin__actions">
              <Button size="sm" onClick={() => resolve(r.id, 'reviewed')}>Mark reviewed</Button>
              <Button size="sm" variant="secondary" onClick={() => resolve(r.id, 'dismissed')}>Dismiss</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
