import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, clearCache, clearToken, getToken, setToken } from './api';

export interface Me {
  userId: string;
  displayName: string | null;
  phone: string | null;
  onboarded: boolean;
  interests: string[];
  /** A birthday of an adult, terms accepted, and a photo. Spark needs all three before joining or hosting. */
  profileComplete?: boolean;
  dateOfBirth?: string | null;
  gender?: string | null;
  termsAccepted?: boolean;
  notifyReminders?: boolean;
  notifyChat?: boolean;
  notifyFollows?: boolean;
  notifySparkUpdates?: boolean;
  notifyInvites?: boolean;
  quietHours?: boolean;
  freeSlots?: string[];
}

interface SessionValue {
  me: Me | null;
  loading: boolean;
  requestCode: (phone: string) => Promise<void>;
  verifyCode: (phone: string, code: string, displayName?: string) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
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
      } catch (e) {
        // Only a rejected token signs the person out. Being offline keeps them signed in.
        if (e instanceof ApiError && e.status === 401) await clearToken();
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

  const refresh = useCallback(async () => {
    setMe(await api<Me>('/me'));
  }, []);

  /** A guest gets a temporary account with a made-up name. They can browse and join; they can upgrade later. */
  const continueAsGuest = useCallback(async () => {
    const res = await api<{ userId: string; token: string }>('/auth/guest', { method: 'POST' });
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
    await clearCache();
    setMe(null);
  }, []);

  const value = useMemo(
    () => ({ me, loading, requestCode, verifyCode, continueAsGuest, signOut, refresh }),
    [me, loading, requestCode, verifyCode, continueAsGuest, signOut, refresh],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
