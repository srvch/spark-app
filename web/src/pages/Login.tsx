import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';

export function Login() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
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
      if (me) navigate('/', { replace: true });
      else setError('You are signed in, but your session could not start. Check that cookies are enabled and try again.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'name_required') setNeedsName(true);
      else setError(err instanceof ApiError ? err.message : 'Could not verify the code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>Sign in</h1>
      {step === 'phone' ? (
        <form onSubmit={sendCode}>
          <label>
            Mobile number
            <input inputMode="numeric" autoComplete="tel-national" maxLength={10} value={digits}
              onChange={(e) => setDigits(e.target.value.replace(/\D/g, ''))} placeholder="9876543210" />
          </label>
          <button disabled={busy}>Send code</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p className="muted">We sent a code to +91 {digits}.</p>
          <label>
            6-digit code
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          {needsName && (
            <label>
              Display name
              <input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <button disabled={busy}>Verify</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
