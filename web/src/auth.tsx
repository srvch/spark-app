import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { api, ApiError } from './api';

export interface User {
  userId: string;
  phone: string;
  displayName: string | null;
  isAdmin: boolean;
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
  if (loading) return <p className="page muted">Loading…</p>;
  if (error) {
    return (
      <div className="page">
        <p className="error" role="alert">{error}</p>
        <button onClick={() => void refresh()}>Try again</button>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
