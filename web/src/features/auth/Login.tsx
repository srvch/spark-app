import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../auth';
import { Button, Field, Icon } from '../../design';
import './login.css';

/** Only same-origin app paths are honoured as a return target; anything else goes home. */
function safeReturnPath(from: unknown): string {
  if (typeof from !== 'string') return '/';
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) return '/';
  if (from === '/login' || from.startsWith('/login?')) return '/';
  return from;
}

export function Login() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeReturnPath((location.state as { from?: unknown } | null)?.from);
  const [digits, setDigits] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [needsName, setNeedsName] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const phone = `+91${digits}`;

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Enter a valid 10-digit Indian mobile number');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/otp/request', { body: { phone } });
      setStep('code');
      if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
        // Dev convenience only: the API exposes this route solely with the console SMS driver.
        api<{ code?: string }>(`/dev/otp/${encodeURIComponent(phone)}`)
          .then((r) => console.log(`[spark] OTP for ${phone}: ${r.code}`))
          .catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code');
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/auth/otp/verify', { body: { phone, code, ...(name ? { displayName: name } : {}) } });
      const me = await refresh();
      if (me) navigate(returnTo, { replace: true });
      else setError('You are signed in, but your session could not start. Check that cookies are enabled and try again.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'name_required') setNeedsName(true);
      else setError(err instanceof ApiError ? err.message : 'Could not verify the code');
    } finally {
      setBusy(false);
    }
  }

  async function continueAsGuest() {
    setError('');
    setBusy(true);
    try {
      await api('/auth/guest', { method: 'POST', body: {} });
      const me = await refresh();
      if (me) navigate(returnTo, { replace: true });
      else setError('Your guest session could not start. Check that cookies are enabled and try again.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start a guest session');
    } finally {
      setBusy(false);
    }
  }

  function changeNumber() {
    setStep('phone');
    setCode('');
    setNeedsName(false);
    setError('');
  }

  return (
    <div className="sp-signin">
      <main className="sp-signin__card">
        <span className="sp-logo sp-signin__logo" aria-hidden="true">
          <Icon name="bolt" size={20} strokeWidth={2} />
        </span>
        <span className="sp-eyebrow">Welcome</span>
        <h1 className="sp-signin__title sp-title">Sign in to Spark</h1>
        <p className="sp-muted">Find and host small Sparks near you.</p>

        {step === 'phone' ? (
          <form className="sp-signin__form" onSubmit={sendCode}>
            <Field label="Mobile number" prefix="+91">
              <input
                className="sp-input"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                value={digits}
                onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))}
                placeholder="9876543210"
              />
            </Field>
            <Button type="submit" size="lg" loading={busy}>
              Send code
            </Button>
          </form>
        ) : (
          <form className="sp-signin__form" onSubmit={verify}>
            <p className="sp-muted">We sent a code to +91 {digits}.</p>
            <Field label="6-digit code">
              <input
                className="sp-input sp-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="••••••"
              />
            </Field>
            {needsName && (
              <Field label="Display name" hint="Shown to people at your Sparks">
                <input className="sp-input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              </Field>
            )}
            <Button type="submit" size="lg" loading={busy}>
              Verify
            </Button>
            <Button variant="ghost" size="sm" onClick={changeNumber} disabled={busy}>
              Change number
            </Button>
          </form>
        )}

        {step === 'phone' && (
          <div className="sp-signin__guest">
            <span className="sp-signin__or">or</span>
            <Button variant="secondary" size="lg" onClick={() => void continueAsGuest()} disabled={busy}>
              Continue as guest
            </Button>
            <p className="sp-muted">Browse, host and join without a number. Guest accounts can't be recovered on another device.</p>
          </div>
        )}

        {error && (
          <p className="sp-banner sp-banner--danger" role="alert">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
