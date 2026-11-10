import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { vi } from 'vitest';
import { useUnreadCount } from './useUnreadCount';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function Probe() {
  const n = useUnreadCount();
  const go = useNavigate();
  return <button onClick={() => go('/inbox')}>unread {n}</button>;
}

afterEach(() => vi.unstubAllGlobals());

describe('useUnreadCount', () => {
  it('fetches on mount and refetches whenever the route changes', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ items: [], unread: 3 })).mockResolvedValueOnce(json({ items: [], unread: 0 }));
    vi.stubGlobal('fetch', fetchFn);
    render(<MemoryRouter><Probe /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'unread 3' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('button', { name: 'unread 0' })).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('keeps 0 when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    render(<MemoryRouter><Probe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'unread 0' })).toBeInTheDocument());
  });
});
