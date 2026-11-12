import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: null as any, refresh: vi.fn() }));
vi.mock('../../auth', () => ({ useAuth: () => ({ user: auth.user, refresh: auth.refresh, loading: false, error: null, logout: vi.fn() }) }));
vi.mock('./useInstallPrompt', () => ({ useInstallPrompt: () => ({ mode: 'none', install: vi.fn() }) }));
vi.mock('../../push', () => ({ enablePush: vi.fn(), prefetchPushKey: () => Promise.resolve('k'), pushSupported: () => true }));

import { OnboardingGate } from './OnboardingGate';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const user = (over: object = {}) => ({ userId: 'u1', phone: '+919876543210', displayName: 'Asha', isAdmin: false, isGuest: false, onboarded: false, ...over });

beforeEach(() => auth.refresh.mockReset().mockResolvedValue(null));
afterEach(() => vi.unstubAllGlobals());

describe('OnboardingGate', () => {
  it('shows the tour to someone who has not seen it', () => {
    auth.user = user();
    render(<OnboardingGate />);
    expect(screen.getByRole('heading', { name: 'Small meetups, close to you' })).toBeInTheDocument();
  });

  it.each([[true], [undefined]])('shows nothing when onboarded is %s', (onboarded) => {
    auth.user = user({ onboarded });
    render(<OnboardingGate />);
    expect(screen.queryByRole('heading', { name: 'Small meetups, close to you' })).not.toBeInTheDocument();
  });

  it('shows nothing when nobody is signed in', () => {
    auth.user = null;
    render(<OnboardingGate />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('records that it was seen, refreshes the user and goes away', async () => {
    auth.user = user();
    const f = vi.fn().mockResolvedValue(json({ onboarded: true }));
    vi.stubGlobal('fetch', f);
    render(<OnboardingGate />);
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(auth.refresh).toHaveBeenCalled());
    const call = f.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(String(call[0])).toContain('/api/me');
    expect(JSON.parse(call[1].body)).toEqual({ onboarded: true });
    expect(screen.queryByRole('heading', { name: 'Small meetups, close to you' })).not.toBeInTheDocument();
  });

  it('never traps the person if saving fails: it still goes away', async () => {
    auth.user = user();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ code: 'internal', message: 'Boom' }, 500)));
    render(<OnboardingGate />);
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Small meetups, close to you' })).not.toBeInTheDocument());
  });
});
