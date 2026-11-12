import { useState } from 'react';
import { api } from '../../api';
import { useAuth } from '../../auth';
import { Onboarding } from './Onboarding';

/** Shows the first-run tour once to people who have not seen it. Seeing it is saved on the account, not just this device. */
export function OnboardingGate() {
  const { user, refresh } = useAuth();
  const [done, setDone] = useState(false);
  // Only an explicit `false` means "not seen yet": accounts that predate the flag are treated as done.
  if (!user || user.onboarded !== false || done) return null;

  async function finish() {
    setDone(true); // go away at once; saving is best-effort and must never trap anyone
    try {
      await api('/me', { method: 'PATCH', body: { onboarded: true } });
      await refresh();
    } catch {
      /* they will simply see it once more next time */
    }
  }
  return <Onboarding onFinish={() => void finish()} />;
}
