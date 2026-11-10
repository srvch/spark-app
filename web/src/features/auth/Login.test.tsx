import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { Login } from './Login';
import * as authModule from '../../auth';

const SIGNED_IN = { userId: 'u1', phone: '+919876543210', displayName: 'Asha', isAdmin: false };
const refresh = vi.fn().mockResolvedValue(SIGNED_IN);
vi.spyOn(authModule, 'useAuth').mockReturnValue({ user: null, loading: false, error: null, refresh, logout: vi.fn() });

function mockFetch(responses: Array<{ status: number; body: unknown }>) {
  const fn = vi.fn();
  for (const r of responses) {
    fn.mockResolvedValueOnce(new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } }));
  }
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('Login', () => {
  it('requests an OTP, then verifies it with a display name', async () => {
    const fetchFn = mockFetch([
      { status: 200, body: { ok: true } },
      { status: 400, body: { code: 'name_required', message: 'Choose a display name to continue' } },
      { status: 200, body: { userId: 'u1' } },
    ]);
    render(<MemoryRouter><Login /></MemoryRouter>);

    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await screen.findByLabelText(/6-digit code/i);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ phone: '+919876543210' });

    await userEvent.type(screen.getByLabelText(/6-digit code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    await screen.findByLabelText(/display name/i);

    await userEvent.type(screen.getByLabelText(/display name/i), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchFn.mock.calls[2][1].body)).toEqual({ phone: '+919876543210', code: '123456', displayName: 'Asha' });
  });

  it('shows an error for an invalid code', async () => {
    mockFetch([
      { status: 200, body: { ok: true } },
      { status: 400, body: { code: 'otp_invalid', message: 'That code is not valid' } },
    ]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '000000');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(await screen.findByText(/that code is not valid/i)).toBeInTheDocument();
  });

  it('rejects a malformed number without calling the API', async () => {
    const fetchFn = mockFetch([]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText(/mobile number/i), '12345');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    expect(await screen.findByText(/valid 10-digit/i)).toBeInTheDocument();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('shows a session error and does not navigate when refresh returns null after verify', async () => {
    mockFetch([
      { status: 200, body: { ok: true } },
      { status: 200, body: { userId: 'u1' } },
    ]);
    refresh.mockResolvedValueOnce(null);
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<p>Home page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/signed in, but your session could not start/i);
    expect(screen.queryByText('Home page')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('returns to the page the user came from after signing in', async () => {
    mockFetch([
      { status: 200, body: { ok: true } },
      { status: 200, body: { userId: 'u1' } },
    ]);
    function Where() {
      const l = useLocation();
      return <p>at {l.pathname}{l.search}</p>;
    }
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/sparks/s1?x=1' } }]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await userEvent.type(await screen.findByLabelText(/6-digit code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(await screen.findByText('at /sparks/s1?x=1')).toBeInTheDocument();
  });

  it.each([['//evil.example.com'], ['https://evil.example.com'], ['/login'], ['javascript:alert(1)']])(
    'ignores an unsafe return path %s and goes home',
    async (from) => {
      mockFetch([
        { status: 200, body: { ok: true } },
        { status: 200, body: { userId: 'u1' } },
      ]);
      render(
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<p>Home page</p>} />
          </Routes>
        </MemoryRouter>,
      );
      await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
      await userEvent.click(screen.getByRole('button', { name: /send code/i }));
      await userEvent.type(await screen.findByLabelText(/6-digit code/i), '123456');
      await userEvent.click(screen.getByRole('button', { name: /verify/i }));
      expect(await screen.findByText('Home page')).toBeInTheDocument();
    },
  );

  it('lets the user go back to change the number', async () => {
    mockFetch([{ status: 200, body: { ok: true } }]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await screen.findByLabelText(/6-digit code/i);
    await userEvent.click(screen.getByRole('button', { name: /change number/i }));
    expect(screen.getByLabelText(/mobile number/i)).toHaveValue('9876543210');
    expect(screen.queryByLabelText(/6-digit code/i)).not.toBeInTheDocument();
  });

  it('shows the +91 prefix and disables the button while sending', async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => { resolve = r; })));
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.getByText('+91')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/mobile number/i), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    expect(screen.getByRole('button', { name: /send code/i })).toBeDisabled();
    resolve(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
    await screen.findByLabelText(/6-digit code/i);
  });

  describe('guest mode', () => {
    it('continues as a guest: starts a guest session, refreshes the user and goes home', async () => {
      refresh.mockClear();
      const fetchFn = mockFetch([{ status: 200, body: { userId: 'g1' } }]);
      render(
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<p>home page</p>} />
          </Routes>
        </MemoryRouter>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));
      expect(await screen.findByText('home page')).toBeInTheDocument();
      expect(String(fetchFn.mock.calls[0][0])).toContain('/api/auth/guest');
      expect(fetchFn.mock.calls[0][1].method).toBe('POST');
      expect(refresh).toHaveBeenCalled();
    });

    it('shows why a guest session could not start', async () => {
      mockFetch([{ status: 429, body: { code: 'rate_limited', message: 'Too many guest sessions from this network. Try again later.' } }]);
      render(<MemoryRouter><Login /></MemoryRouter>);
      await userEvent.click(screen.getByRole('button', { name: 'Continue as guest' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Too many guest sessions');
    });
  });
});
