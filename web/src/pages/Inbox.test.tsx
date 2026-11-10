import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Inbox } from './Inbox';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('Inbox', () => {
  it('lists notifications with links and marks them read', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({
        unread: 1,
        items: [
          { id: 'n1', type: 'request_accepted', title: 'You are in! Your request was accepted', sparkId: 's1', read: false, createdAt: new Date().toISOString() },
          { id: 'n2', type: 'spark_cancelled', title: 'A Spark you joined was cancelled', sparkId: 's2', read: true, createdAt: new Date().toISOString() },
        ],
      }))
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal('fetch', fetchFn);

    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/your request was accepted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /your request was accepted/i })).toHaveAttribute('href', '/sparks/s1');
    expect(fetchFn.mock.calls[1][0]).toBe('/api/notifications/read');
  });

  it('shows an empty state', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json({ unread: 0, items: [] }))
      .mockResolvedValueOnce(json({ ok: true })));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument();
  });
});
