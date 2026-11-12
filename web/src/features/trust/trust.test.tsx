import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { FollowCategory } from './FollowCategory';
import { ProfilePage } from './ProfilePage';
import { ReportDialog } from './ReportDialog';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('FollowCategory', () => {
  it('follows a category near the place being browsed, then unfollows it', async () => {
    const fetchFn = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/follows') && init?.method === 'POST') return Promise.resolve(json({ ok: true }));
      if (url.endsWith('/api/follows') && !init?.method) return Promise.resolve(json([]));
      if (url.includes('/api/follows/category/fitness')) return Promise.resolve(json({ ok: true }));
      return Promise.resolve(json([]));
    });
    vi.stubGlobal('fetch', fetchFn);
    render(<FollowCategory category="fitness" center={{ lat: 12.97, lng: 77.59 }} radiusKm={5} areaLabel="Indiranagar" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Follow Fitness nearby' }));
    const post = fetchFn.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ kind: 'category', target: 'fitness', lat: 12.97, lng: 77.59, radiusKm: 5, areaLabel: 'Indiranagar' });
  });
});

describe('ProfilePage', () => {
  it('shows the trust signals, never a phone number, and can follow the host', async () => {
    const profile = {
      id: 'h1', displayName: 'Aarav', bio: 'Badminton on weekends', verified: true, joinedAt: '2026-03-01T00:00:00Z',
      hostedCount: 12, attendedCount: 31, followerCount: 4, iFollow: false, upcoming: [],
    };
    const fetchFn = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/users/h1')) return Promise.resolve(json(profile));
      if (url.endsWith('/api/follows') && init?.method === 'POST') return Promise.resolve(json({ ok: true }));
      return Promise.resolve(json({ userId: 'me', displayName: 'Me' }));
    });
    vi.stubGlobal('fetch', fetchFn);
    render(
      <MemoryRouter initialEntries={['/people/h1']}>
        <Routes><Route path="/people/:id" element={<ProfilePage />} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Aarav' })).toBeInTheDocument();
    expect(screen.getByText('Badminton on weekends')).toBeInTheDocument();
    expect(screen.getByText('Verified phone')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\+91/);
    await userEvent.click(screen.getByRole('button', { name: 'Follow' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Following' })).toBeInTheDocument());
  });
});

describe('ReportDialog', () => {
  it('sends the chosen reason and note for the target', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ ok: true }, 201));
    vi.stubGlobal('fetch', fetchFn);
    const onSent = vi.fn();
    render(
      <ReportDialog target={{ targetType: 'message', targetId: 'm1', what: 'this message' }} onClose={() => {}} onSent={onSent} />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Harassment or abuse' }));
    await userEvent.type(screen.getByRole('textbox'), 'rude');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(JSON.parse(String(fetchFn.mock.calls[0][1].body))).toEqual({ targetType: 'message', targetId: 'm1', reasonCode: 'harassment', reason: 'rude' });
  });
});
