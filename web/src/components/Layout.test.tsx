import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { vi } from 'vitest';
import { Layout } from './Layout';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

let go: (to: string) => void = () => {};
function Nav() {
  const navigate = useNavigate();
  go = (to) => navigate(to);
  return null;
}

describe('Layout unread badge', () => {
  it('refetches the unread count on route change and hides the badge at 0', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ unread: 3, items: [] }))
      .mockResolvedValueOnce(json({ unread: 0, items: [] }));
    vi.stubGlobal('fetch', fetchFn);

    render(
      <MemoryRouter initialEntries={['/']}>
        <Nav />
        <Layout>
          <Routes>
            <Route path="/" element={<p>home</p>} />
            <Route path="/inbox" element={<p>inbox</p>} />
          </Routes>
        </Layout>
      </MemoryRouter>,
    );

    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledTimes(1);

    act(() => go('/inbox'));

    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
    expect(fetchFn.mock.calls[1][0]).toBe('/api/notifications');
    await waitFor(() => expect(screen.queryByText('3')).not.toBeInTheDocument());
    expect(document.querySelector('.badge')).toBeNull();
  });
});
