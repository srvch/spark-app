import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

interface Report { id: string; targetType: string; targetId: string; reason: string; reporterName: string | null; createdAt: string }

export function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<Report[]>('/admin/reports').then(setReports).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function resolve(id: string, status: 'reviewed' | 'dismissed') {
    await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status } });
    load();
  }

  return (
    <>
      <h1>Open reports</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {reports.length === 0 && !error && <p className="muted">Nothing to review.</p>}
      {reports.map((r) => (
        <div className="card" key={r.id}>
          <strong>{r.targetType}: {r.targetId}</strong>
          <div>{r.reason}</div>
          <div className="muted">Reported by {r.reporterName ?? 'unknown'}</div>
          <div className="row">
            <button onClick={() => resolve(r.id, 'reviewed')}>Mark reviewed</button>
            <button className="secondary" onClick={() => resolve(r.id, 'dismissed')}>Dismiss</button>
          </div>
        </div>
      ))}
    </>
  );
}
