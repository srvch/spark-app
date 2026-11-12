import { useEffect, useRef, useState } from 'react';
import { Button, Icon, Modal, buttonClass } from '../../design';
import { canNativeShare, copyText, shareMessage, sparkShareUrl, whatsappHref } from '../../lib/share';
import './share.css';

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spark: { id: string; title: string };
  /** The host has just created this Spark: celebrate and invite. */
  justCreated?: boolean;
}

export function ShareDialog({ open, onOpenChange, spark, justCreated = false }: ShareDialogProps) {
  const url = sparkShareUrl(spark.id);
  const text = shareMessage(spark.title);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    setError('');
    if (await copyText(url)) {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } else {
      setError('Could not copy. Select the link and copy it by hand.');
    }
  }

  async function nativeShare() {
    setError('');
    try {
      await navigator.share({ title: `${spark.title} · Spark`, text, url });
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') setError('Could not open the share sheet.');
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={justCreated ? "Spark created" : "Share"} variant="dialog">
      <div className="sp-share">
        <header className="sp-pagehead">
          <span className="sp-eyebrow">{justCreated ? 'Created' : 'Share'}</span>
          <h2 className="sp-title">{justCreated ? 'Your Spark is live' : 'Share this Spark'}</h2>
          <p className="sp-pagehead__sub">
            {justCreated ? 'Invite people to ' : 'Send '}“{spark.title}”. Anyone with the link can see it before signing in.
          </p>
        </header>

        <input
          className="sp-input sp-share__link"
          aria-label="Link to this Spark"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
        />

        <div className="sp-share__actions">
          <Button onClick={() => void copy()} icon={copied ? 'check' : undefined} aria-live="polite">
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <a className={buttonClass('secondary', 'md')} href={whatsappHref(text, url)} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          {canNativeShare() && (
            <Button variant="secondary" onClick={() => void nativeShare()}>
              <Icon name="share" size={16} />
              More…
            </Button>
          )}
        </div>
        {error && (
          <p className="sp-banner sp-banner--danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
