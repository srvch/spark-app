import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api';
import { Button, Modal } from '../../design';

export type ReportTarget = { targetType: 'spark' | 'user' | 'message'; targetId: string; what: string };

export const REASONS = [
  { code: 'spam', label: 'Spam or scam' },
  { code: 'unsafe', label: 'Feels unsafe' },
  { code: 'harassment', label: 'Harassment or abuse' },
  { code: 'other', label: 'Something else' },
] as const;

/** One dialog for every report: pick a reason, optionally add a note. */
export function ReportDialog({ target, onClose, onSent }: { target: ReportTarget | null; onClose: () => void; onSent?: () => void }) {
  const [code, setCode] = useState<string>('spam');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      await api('/reports', { body: { targetType: target.targetType, targetId: target.targetId, reasonCode: code, reason: note.trim() } });
      setNote('');
      onSent?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the report');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={target !== null} onOpenChange={(o) => !o && onClose()} title="Report" variant="dialog">
      <form className="sp-report" onSubmit={submit}>
        <h2 className="sp-title">Report {target?.what ?? 'this'}</h2>
        <p className="sp-muted">Reports go to the Spark team. The person is not told who reported them.</p>
        <fieldset className="sp-report__reasons">
          <legend className="sp-field__label">Why?</legend>
          {REASONS.map((r) => (
            <label key={r.code} className="sp-report__reason">
              <input type="radio" name="reason" value={r.code} checked={code === r.code} onChange={() => setCode(r.code)} />
              <span>{r.label}</span>
            </label>
          ))}
        </fieldset>
        <label className="sp-field">
          <span className="sp-field__label">Add a note (optional)</span>
          <textarea className="sp-input" value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="sp-banner sp-banner--danger" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</Button>
      </form>
    </Modal>
  );
}
