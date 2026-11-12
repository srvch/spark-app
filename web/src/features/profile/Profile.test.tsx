import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: { userId: 'u1', phone: '+919876543210', displayName: 'Saurav', isAdmin: false } as any,
  refresh: vi.fn(),
  logout: vi.fn(),
}));
vi.mock('../../auth', () => ({ useAuth: () => ({ ...auth, loading: false, error: null }) }));

const push = vi.hoisted(() => ({ status: 'off' as string, enable: vi.fn() }));
vi.mock('../onboarding/useInstallPrompt', () => ({ useInstallPrompt: () => ({ mode: 'none', install: vi.fn() }) }));
vi.mock('../../push', () => ({
  pushStatus: () => Promise.resolve(push.status),
  enablePush: (...a: unknown[]) => push.enable(...a),
  prefetchPushKey: () => Promise.resolve('k'),
  pushSupported: () => push.status !== 'unsupported',
}));

import { Profile } from './Profile';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const stats = { hosted: 3, joined: 5, memberSince: '2026-11-10T08:00:00Z' };

function page(fetchFn = vi.fn().mockImplementation(async (url: string) => (String(url).endsWith('/me/stats') ? json(stats) : json({})))) {
  vi.stubGlobal('fetch', fetchFn);
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/inbox" element={<p>inbox page</p>} />
        <Route path="/admin" element={<p>admin page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchFn;
}

beforeEach(() => {
  push.status = 'off';
  push.enable.mockReset().mockResolvedValue('enabled');
  auth.user = { userId: 'u1', phone: '+919876543210', displayName: 'Saurav', isAdmin: false };
  auth.refresh.mockReset().mockResolvedValue(auth.user);
  auth.logout.mockReset().mockResolvedValue(undefined);
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('Profile', () => {
  it('shows who I am: name, initial, masked phone', async () => {
    page();
    expect(screen.getByRole('heading', { name: 'My Profile' })).toBeInTheDocument();
    expect(screen.getByText('Saurav')).toBeInTheDocument();
    expect(screen.getByText('S', { selector: '.sp-avatar' })).toBeInTheDocument();
    expect(screen.getByText('+91 ••••••3210')).toBeInTheDocument();
    expect(screen.queryByText('+919876543210')).not.toBeInTheDocument();
  });

  it('shows hosted / joined counts and member-since from the API', async () => {
    page();
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('Hosted')).toBeInTheDocument();
    expect(screen.getByText('Joined')).toBeInTheDocument();
  });

  it('degrades gracefully when stats fail', async () => {
    page(vi.fn().mockResolvedValue(json({ code: 'internal', message: 'boom' }, 500)));
    expect(await screen.findByText(/Could not load your stats/)).toBeInTheDocument();
    expect(screen.getByText('Saurav')).toBeInTheDocument();
  });

  it('edits the display name, saves it, and refreshes the session user', async () => {
    const f = page();
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    const input = screen.getByRole('textbox', { name: 'Display name' });
    await userEvent.clear(input);
    await userEvent.type(input, '  Saurav C  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(auth.refresh).toHaveBeenCalled());
    const call = f.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(String(call[0])).toContain('/api/me');
    expect(JSON.parse(call[1].body)).toEqual({ displayName: 'Saurav C' });
    expect(screen.queryByRole('textbox', { name: 'Display name' })).not.toBeInTheDocument();
  });

  it('will not save a blank name and can be cancelled', async () => {
    page();
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    await userEvent.clear(screen.getByRole('textbox', { name: 'Display name' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Saurav')).toBeInTheDocument();
  });

  it('shows the server error when saving fails and stays in edit mode', async () => {
    const f = vi.fn().mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? json({ code: 'invalid_input', message: 'Too long' }, 400) : String(url).endsWith('/me/stats') ? json(stats) : json({}),
    );
    page(f);
    await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Display name' }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too long');
    expect(screen.getByRole('textbox', { name: 'Display name' })).toBeInTheDocument();
  });

  it('switches appearance between Light and Dark', async () => {
    page();
    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('reveals the new theme with the circular wipe when the browser supports it', async () => {
    const animate = vi.fn();
    (document.documentElement as any).animate = animate;
    (document as any).startViewTransition = (cb: () => void) => {
      cb();
      return { ready: Promise.resolve() };
    };
    try {
      page();
      await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
      expect(document.documentElement.dataset.theme).toBe('dark');
      await waitFor(() => expect(animate).toHaveBeenCalled());
      expect(animate.mock.calls[0][1].pseudoElement).toBe('::view-transition-new(root)');
    } finally {
      delete (document as any).startViewTransition;
      delete (document.documentElement as any).animate;
    }
  });

  it('links to the inbox, and to moderation only for admins', async () => {
    page();
    expect(screen.getByRole('link', { name: /Inbox/ })).toHaveAttribute('href', '/inbox');
    expect(screen.queryByRole('link', { name: /Moderation/ })).not.toBeInTheDocument();
  });

  it('shows the moderation link for an admin', async () => {
    auth.user = { ...auth.user, isAdmin: true };
    page();
    expect(screen.getByRole('link', { name: /Moderation/ })).toHaveAttribute('href', '/admin');
  });

  it('signs out and goes to the sign-in page', async () => {
    page();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalled());
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  describe('as a guest', () => {
    beforeEach(() => {
      auth.user = { userId: 'g1', phone: null, displayName: 'Guest 4821', isAdmin: false, isGuest: true };
    });

    it('says so instead of showing a phone number, and explains what a guest account is', async () => {
      page();
      expect(screen.getByText('Guest 4821')).toBeInTheDocument();
      expect(screen.getByText('Guest account')).toBeInTheDocument();
      expect(screen.getByText(/can't get back into this account/i)).toBeInTheDocument();
    });

    it('offers to sign in with a number, which leaves the guest session', async () => {
      page();
      await userEvent.click(screen.getByRole('button', { name: 'Sign in with your number' }));
      await waitFor(() => expect(auth.logout).toHaveBeenCalled());
      expect(await screen.findByText('login page')).toBeInTheDocument();
    });

    it('can still edit the guest name', async () => {
      page();
      await userEvent.click(screen.getByRole('button', { name: 'Edit name' }));
      expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue('Guest 4821');
    });
  });

  describe('notifications', () => {
    it('shows the two switches, on by default', async () => {
      page();
      expect(await screen.findByRole('switch', { name: 'Reminders before Sparks start' })).toBeChecked();
      expect(screen.getByRole('switch', { name: 'Messages in Spark chats' })).toBeChecked();
    });

    it('reflects what the account has saved', async () => {
      auth.user = { ...auth.user, notifyReminders: false, notifyChat: true };
      page();
      expect(await screen.findByRole('switch', { name: 'Reminders before Sparks start' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'Messages in Spark chats' })).toBeChecked();
    });

    it('saves a change at once and refreshes the user', async () => {
      const f = page();
      await userEvent.click(await screen.findByRole('switch', { name: 'Messages in Spark chats' }));
      expect(screen.getByRole('switch', { name: 'Messages in Spark chats' })).not.toBeChecked(); // immediate, not after the round trip
      await waitFor(() => expect(auth.refresh).toHaveBeenCalled());
      const call = f.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
      expect(JSON.parse(call[1].body)).toEqual({ notifyChat: false });
    });

    it('puts the switch back and says so if saving fails', async () => {
      const f = vi.fn().mockImplementation(async (url: string, init?: RequestInit) =>
        init?.method === 'PATCH' ? json({ code: 'internal', message: 'Boom' }, 500) : String(url).endsWith('/me/stats') ? json(stats) : json({}),
      );
      page(f);
      await userEvent.click(await screen.findByRole('switch', { name: 'Reminders before Sparks start' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/Could not save/);
      expect(screen.getByRole('switch', { name: 'Reminders before Sparks start' })).toBeChecked();
    });

    it('offers to turn on push for this device, and reports success', async () => {
      page();
      await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
      expect(push.enable).toHaveBeenCalled();
      expect(await screen.findByText('Notifications are on for this device.')).toBeInTheDocument();
    });

    it.each([
      ['enabled', 'Notifications are on for this device.'],
      ['denied', /blocked in your browser/i],
      ['unsupported', /add Spark to your Home Screen/i],
    ] as const)('explains the state when push is %s', async (status, text) => {
      push.status = status;
      page();
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Turn on notifications' })).not.toBeInTheDocument();
    });

    it('explains a denial that happens when asking', async () => {
      push.enable.mockResolvedValue('denied');
      page();
      await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
      expect(await screen.findByText(/blocked in your browser/i)).toBeInTheDocument();
    });
  });

  it('can replay the tour from "How Spark works", and closing it changes nothing', async () => {
    const f = page();
    await userEvent.click(screen.getByRole('button', { name: 'How Spark works' }));
    expect(await screen.findByRole('heading', { name: 'Small meetups, close to you' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('heading', { name: 'Small meetups, close to you' })).not.toBeInTheDocument();
    expect(f.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false); // replaying does not rewrite the account
  });
});
