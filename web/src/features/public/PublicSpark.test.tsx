import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: null as any }));
vi.mock('../../auth', () => ({ useAuth: () => ({ user: auth.user, loading: false, error: null, refresh: vi.fn(), logout: vi.fn() }) }));

import { PublicSpark } from './PublicSpark';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const spark = (over: Record<string, unknown> = {}) => ({
  id: 's1', title: 'Board games and snacks', description: 'Carrom, ludo and card games.', category: 'gaming', areaLabel: 'Dholi Pyau',
  startsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(), endsAt: new Date(Date.now() + 4.5 * 3_600_000).toISOString(),
  capacity: 8, joinMode: 'instant', joinedCount: 1, hostName: 'Aarav', status: 'active', ...over,
});

function Login() {
  const { state } = useLocation();
  return <p>login page, return to {(state as { from?: string } | null)?.from}</p>;
}

function page(handler: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async () => handler()));
  return render(
    <MemoryRouter initialEntries={['/join/s1']}>
      <Routes>
        <Route path="/join/:id" element={<PublicSpark />} />
        <Route path="/login" element={<Login />} />
        <Route path="/sparks/:id" element={<p>spark page</p>} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => (auth.user = null));
afterEach(() => vi.unstubAllGlobals());

describe('PublicSpark', () => {
  it('shows what a stranger may see, and says the venue comes after joining', async () => {
    page(() => json(spark()));
    expect(await screen.findByRole('heading', { name: 'Board games and snacks' })).toBeInTheDocument();
    expect(screen.getByText('Gaming')).toBeInTheDocument();
    expect(screen.getByText('Dholi Pyau')).toBeInTheDocument();
    expect(screen.getByText(/hosted by Aarav/)).toBeInTheDocument();
    expect(screen.getByText('Carrom, ludo and card games.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 of 8 joined' })).toBeInTheDocument();
    expect(screen.getByText(/exact venue is shared once you join/i)).toBeInTheDocument();
  });

  it('sends a signed-out visitor to sign in and back to the Spark afterwards', async () => {
    page(() => json(spark()));
    await userEvent.click(await screen.findByRole('button', { name: 'Join Spark' }));
    expect(await screen.findByText('login page, return to /sparks/s1')).toBeInTheDocument();
  });

  it('takes a signed-in visitor straight to the Spark', async () => {
    auth.user = { userId: 'u1', displayName: 'Me', phone: null, isGuest: true, isAdmin: false };
    page(() => json(spark()));
    await userEvent.click(await screen.findByRole('button', { name: 'Join Spark' }));
    expect(await screen.findByText('spark page')).toBeInTheDocument();
  });

  it('says a Spark is full, and does not offer to join', async () => {
    page(() => json(spark({ joinedCount: 8 })));
    expect(await screen.findByRole('button', { name: 'This Spark is full' })).toBeDisabled();
  });

  it('says a Spark has ended and points to others nearby', async () => {
    page(() => json(spark({ status: 'ended' })));
    expect(await screen.findByText('This Spark has ended')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join Spark' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Sparks/ })).toHaveAttribute('href', '/');
  });

  it('is kind about a Spark that does not exist or was cancelled', async () => {
    page(() => json({ code: 'not_found', message: 'This Spark is not available' }, 404));
    expect(await screen.findByText("This Spark isn't available")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Sparks/ })).toBeInTheDocument();
  });

  it('shows a loading state first', () => {
    page(() => json(spark()));
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });
});
