import { useEffect, useRef, useState } from 'react';
import { Button, Icon, Modal, buttonClass } from '../../design';
import { qrDataUrl, qrPoster } from '../../lib/qr';
import { canNativeShare, copyText, shareMessage, sparkShareUrl, whatsappHref, type ShareDetails } from '../../lib/share';
import './share.css';

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spark: { id: string; title: string };
  /** The host has just created this Spark: celebrate and invite. */
  justCreated?: boolean;
  /** When and where it is, for the WhatsApp text (never the exact venue). */
  details?: ShareDetails;
}

export function ShareDialog({ open, onOpenChange, spark, justCreated = false, details }: ShareDialogProps) {
  const url = sparkShareUrl(spark.id);
  const text = shareMessage(spark.title, details);
  const [qr, setQr] = useState<string | null>(null);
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

  async function showQr() {
    setError('');
    try {
      setQr(await qrDataUrl(url));
    } catch {
      setError('Could not make the QR code. Try again.');
    }
  }

  async function downloadPoster() {
    setError('');
    try {
      const blob = await qrPoster(spark.title, url);
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = 'spark-qr.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 0);
    } catch {
      setError('Could not save the poster. Try again.');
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
        <div className="sp-share__qr">
          {qr ? (
            <img src={qr} alt={`QR code for ${spark.title}`} width={180} height={180} />
          ) : (
            <Button variant="secondary" onClick={() => void showQr()}>
              Show QR code
            </Button>
          )}
          {qr && (
            <Button variant="secondary" onClick={() => void downloadPoster()}>
              Download poster
            </Button>
          )}
          <p className="sp-muted">For cafés and campuses: print it and let people scan it to join.</p>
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
