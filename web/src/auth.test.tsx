import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { ApiError } from './api';
import { AuthProvider, RequireAuth, useAuth } from './auth';

const USER = { userId: 'u1', phone: '+919876543210', displayName: 'Asha', isAdmin: false };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Proc = { on(e: string, f: () => void): void; off(e: string, f: () => void): void };
const proc = (globalThis as unknown as { process: Proc }).process;

let auth: ReturnType<typeof useAuth>;
function Probe() {
  auth = useAuth();
  return <p>{auth.loading ? 'loading' : auth.user ? `user:${auth.user.userId}` : 'anon'}|{auth.error ?? 'noerr'}</p>;
}

function renderProbe() {
  return render(<AuthProvider><Probe /></AuthProvider>);
}

describe('AuthProvider', () => {
  it('401 on /me -> user null, error null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(401, { code: 'unauthorized', message: 'no' })));
    renderProbe();
    expect(await screen.findByText('anon|noerr')).toBeInTheDocument();
  });

  it('network failure -> error set, does not throw', async () => {
    const unhandled = vi.fn();
    proc.on('unhandledRejection', unhandled);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderProbe();
    expect(await screen.findByText(/anon\|Network error/)).toBeInTheDocument();
    await act(async () => {
      await expect(auth.refresh()).resolves.toBeNull();
    });
    await new Promise((r) => setTimeout(r, 10));
    proc.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('success -> user set and refresh resolves the user', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(200, USER)));
    renderProbe();
    expect(await screen.findByText('user:u1|noerr')).toBeInTheDocument();
    let u: unknown;
    await act(async () => { u = await auth.refresh(); });
    expect(u).toEqual(USER);
  });

  it('logout failure rejects with ApiError and keeps the user', async () => {
    const fn = vi.fn()
      .mockResolvedValueOnce(json(200, USER))
      .mockResolvedValueOnce(json(500, { code: 'boom', message: 'bad' }));
    vi.stubGlobal('fetch', fn);
    renderProbe();
    await screen.findByText('user:u1|noerr');
    await act(async () => {
      await expect(auth.logout()).rejects.toBeInstanceOf(ApiError);
    });
    expect(screen.getByText('user:u1|noerr')).toBeInTheDocument();
  });

  it('logout success clears the user', async () => {
    const fn = vi.fn()
      .mockResolvedValueOnce(json(200, USER))
      .mockResolvedValueOnce(json(200, { ok: true }));
    vi.stubGlobal('fetch', fn);
    renderProbe();
    await screen.findByText('user:u1|noerr');
    await act(async () => { await auth.logout(); });
    await waitFor(() => expect(screen.getByText('anon|noerr')).toBeInTheDocument());
  });
});

describe('RequireAuth', () => {
  function renderGuarded() {
    return render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<h1>Login page</h1>} />
            <Route path="/" element={<RequireAuth><h1>Secret</h1></RequireAuth>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
  }

  it('redirects to /login on 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(401, { code: 'unauthorized', message: 'no' })));
    renderGuarded();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('shows the error with Try again instead of redirecting, then recovers', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json(200, USER));
    vi.stubGlobal('fetch', fn);
    renderGuarded();
    expect(await screen.findByRole('alert')).toHaveTextContent(/network error/i);
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Secret')).toBeInTheDocument();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('remembers where the user was going when it redirects to /login', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(401, { code: 'unauthorized', message: 'no' })));
    function LoginProbe() {
      const l = useLocation();
      return <h1>Login from {(l.state as { from?: string } | null)?.from ?? 'nowhere'}</h1>;
    }
    render(
      <MemoryRouter initialEntries={['/sparks/s1?x=1']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginProbe />} />
            <Route path="/sparks/:id" element={<RequireAuth><h1>Secret</h1></RequireAuth>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Login from /sparks/s1?x=1')).toBeInTheDocument();
  });
});
