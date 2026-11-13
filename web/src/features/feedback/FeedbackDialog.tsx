import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Button, Field, Modal } from '../../design';
import './feedback.css';

export type FeedbackKind = 'feature' | 'bug';

const COPY: Record<FeedbackKind, { title: string; intro: string; titlePlaceholder: string; bodyPlaceholder: string; cta: string; done: string }> = {
  feature: {
    title: 'Request a feature',
    intro: 'Tell us what would make Spark better for you.',
    titlePlaceholder: 'Dark map',
    bodyPlaceholder: 'What would you like, and why would it help?',
    cta: 'Send request',
    done: 'Thanks. We have your request.',
  },
  bug: {
    title: 'Report a bug',
    intro: 'Tell us what went wrong, and what you were doing.',
    titlePlaceholder: 'Map freezes when I pan',
    bodyPlaceholder: 'What happened, and what did you expect to happen?',
    cta: 'Send report',
    done: 'Thanks. We will look into it.',
  },
};

/** One dialog for both: a feature request or a bug report, sent with the screen it came from. */
export function FeedbackDialog({ kind, open, onOpenChange }: { kind: FeedbackKind; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { pathname } = useLocation();
  const copy = COPY[kind];
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (open) {
      setSent(false);
      setError('');
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/feedback', { body: { kind, title: title.trim(), body: body.trim(), page: pathname } });
      setTitle('');
      setBody('');
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={copy.title} variant="dialog">
      <form className="fb" onSubmit={submit}>
        <header className="fb__head">
          <span className="sp-eyebrow">Feedback</span>
          <h2 className="fb__title">{copy.title}</h2>
          <p className="sp-muted">{copy.intro}</p>
        </header>
        {sent ? (
          <p className="fb__done" role="status">{copy.done}</p>
        ) : (
          <>
            <Field label="Title">
              <input className="sp-input" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={120} required placeholder={copy.titlePlaceholder} />
            </Field>
            <Field label="Details">
              <textarea className="sp-input" rows={5} value={body} onChange={(e) => setBody(e.target.value)} minLength={10} maxLength={2000} required placeholder={copy.bodyPlaceholder} />
            </Field>
            {error && <p className="sp-banner sp-banner--danger" role="alert">{error}</p>}
            <Button type="submit" loading={busy}>{copy.cta}</Button>
          </>
        )}
      </form>
    </Modal>
  );
}
