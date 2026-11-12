import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Button } from './design';
import { api, ApiError } from './api';

export interface User {
  userId: string;
  /** null for guests */
  phone: string | null;
  displayName: string | null;
  isAdmin: boolean;
  isGuest: boolean;
  notifyReminders?: boolean;
  notifyChat?: boolean;
  notifyFollows?: boolean;
  bio?: string;
  quietHours?: boolean;
  timezone?: string;
  onboarded?: boolean;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  refresh(): Promise<User | null>;
  logout(): Promise<void>;
}

const Ctx = createContext<AuthState>({ user: null, loading: true, error: null, refresh: async () => null, logout: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setErrorState] = useState<string | null>(null);
  const errorRef = useRef<string | null>(null);
  const setError = (msg: string | null) => {
    errorRef.current = msg;
    setErrorState(msg);
  };

  const refresh = useCallback(async (): Promise<User | null> => {
    if (errorRef.current) setLoading(true); // retrying after an error
    try {
      const me = await api<User>('/me');
      setUser(me);
      setError(null);
      return me;
    } catch (err) {
      setUser(null);
      if (err instanceof ApiError && err.status === 401) setError(null);
      else setError(err instanceof ApiError ? err.message : 'Could not reach Spark. Check your connection and try again.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST', body: {} });
    setUser(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ user, loading, error, refresh, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, error, refresh } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <p className="sp-center sp-muted" role="status">
        Loading…
      </p>
    );
  }
  if (error) {
    return (
      <div className="sp-center">
        <p className="sp-banner sp-banner--danger" role="alert">
          {error}
        </p>
        <Button onClick={() => void refresh()}>Try again</Button>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}
