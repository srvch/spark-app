import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, clearToken, getToken, setToken } from './api';

export interface Me {
  userId: string;
  displayName: string | null;
  phone: string | null;
}

interface SessionValue {
  me: Me | null;
  loading: boolean;
  requestCode: (phone: string) => Promise<void>;
  verifyCode: (phone: string, code: string, displayName?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/** Keeps the signed-in user for the whole app. Starts by checking the saved token, so people stay signed in. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (await getToken()) setMe(await api<Me>('/me'));
      } catch {
        await clearToken(); // a stale or revoked token: ask for sign-in again
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const requestCode = useCallback(async (phone: string) => {
    await api('/auth/otp/request', { method: 'POST', body: { phone } });
  }, []);

  const verifyCode = useCallback(async (phone: string, code: string, displayName?: string) => {
    const res = await api<{ userId: string; token: string }>('/auth/otp/verify', {
      method: 'POST',
      body: { phone, code, ...(displayName ? { displayName } : {}) },
    });
    await setToken(res.token);
    setMe(await api<Me>('/me'));
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* signing out locally still works if the server is unreachable */
    }
    await clearToken();
    setMe(null);
  }, []);

  const value = useMemo(() => ({ me, loading, requestCode, verifyCode, signOut }), [me, loading, requestCode, verifyCode, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
