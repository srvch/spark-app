import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { SparkDetail } from './SparkDetail';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const MIN = 60_000;
function spark(over: Record<string, unknown> = {}) {
  return {
    id: 's1', title: 'Study jam', description: '', category: 'study', areaLabel: 'Koramangala',
    startsAt: new Date(Date.now() + 60 * MIN).toISOString(),
    endsAt: new Date(Date.now() + 120 * MIN).toISOString(),
    capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.9, lng: 77.6,
    hostId: 'h1', hostName: 'Asha', status: 'active', myStatus: null, ...over,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

function renderAt(path = '/sparks/s1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Link to="/sparks/s2">go2</Link>
      <Routes>
        <Route path="/sparks/:id" element={<SparkDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

function route(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(url, init)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('SparkDetail', () => {
  it('hides the venue from non-members and shows the venue text (without a map link) to members', async () => {
    route(() => json(spark()));
    const first = renderAt();
    await screen.findByText('Study jam');
    expect(screen.getByText('The exact venue is shared once you join.')).toBeInTheDocument();
    expect(screen.queryByTestId('venue')).not.toBeInTheDocument();
    first.unmount();

    route(() => json(spark({ myStatus: 'joined', venueText: 'Cafe Blue', exactLat: 12.93, exactLng: 77.62 })));
    renderAt();
    expect(await screen.findByText('Cafe Blue')).toBeInTheDocument();
    expect(screen.getByTestId('venue')).toHaveTextContent('Cafe Blue');
    expect(screen.queryByText('The exact venue is shared once you join.')).not.toBeInTheDocument();
    // The exact point is only a neighbourhood centroid today, so no precise "Open on map" link is offered.
    expect(screen.queryByRole('link', { name: /open on map/i })).not.toBeInTheDocument();
  });

  it('shows the facts, capacity and countdown in the header', async () => {
    route(() => json(spark({ joinedCount: 3 })));
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Study jam' })).toBeInTheDocument();
    expect(screen.getByText('Study')).toBeInTheDocument();
    expect(screen.getByText(/Koramangala/)).toBeInTheDocument();
    expect(screen.getByText(/hosted by/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Asha' })).toHaveAttribute('href', expect.stringMatching(/^\/people\//));
    expect(screen.getByText('3 of 6 joined')).toBeInTheDocument();
    expect(screen.getByText(/in (59|60) min|in 1 h/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back/i })).toHaveAttribute('href', '/');
  });

  it('shows the right state for each membership status', async () => {
    route(() => json(spark({ myStatus: 'requested', joinMode: 'approval' })));
    const a = renderAt();
    expect(await screen.findByText('Request sent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw request' })).toBeEnabled();
    a.unmount();

    route(() => json(spark({ myStatus: 'joined', venueText: 'Cafe Blue' })));
    const b = renderAt();
    expect(await screen.findByRole('button', { name: 'Leave' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Join Spark' })).not.toBeInTheDocument();
    b.unmount();

    route(() => json(spark({ myStatus: 'declined' })));
    const c = renderAt();
    expect(await screen.findByText('Your request was declined.')).toBeInTheDocument();
    c.unmount();

    route(() => json(spark({ myStatus: 'removed' })));
    renderAt();
    expect(await screen.findByText('You were removed from this Spark.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join Spark' })).not.toBeInTheDocument();
  });

  it('asks for approval on approval-mode Sparks and disables joining a full instant Spark', async () => {
    route(() => json(spark({ joinMode: 'approval' })));
    const a = renderAt();
    expect(await screen.findByRole('button', { name: 'Request to join' })).toBeEnabled();
    a.unmount();

    route(() => json(spark({ joinedCount: 6 })));
    renderAt();
    // a full Spark queues people instead of refusing them
    expect(await screen.findByRole('button', { name: 'Join the waitlist' })).toBeEnabled();
  });

  it('shows a cancelled banner and no join controls for a cancelled Spark', async () => {
    route(() => json(spark({ status: 'cancelled' })));
    renderAt();
    expect(await screen.findByText('This Spark was cancelled.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join Spark' })).not.toBeInTheDocument();
  });

  it('lets the host manage people: accept, decline and remove', async () => {
    const fetchFn = route((url, init) => {
      if (init?.method && init.method !== 'GET') return json({ ok: true });
      return json(spark({
        myStatus: 'host', venueText: 'Old', hostId: 'h1',
        members: [
          { userId: 'h1', displayName: 'Asha', status: 'joined' },
          { userId: 'u2', displayName: 'Ben', status: 'requested' },
          { userId: 'u3', displayName: 'Chi', status: 'joined' },
        ],
      }));
    });
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const calls = fetchFn.mock.calls.filter(([, i]) => i?.method && i.method !== 'GET').map(([u, i]) => `${i?.method} ${u}`);
    expect(calls).toEqual([
      'POST /api/sparks/s1/requests/u2/accept',
      'POST /api/sparks/s1/requests/u2/decline',
      'DELETE /api/sparks/s1/members/u3',
    ]);
  });

  it('closes joining 15 minutes after the start even though the Spark has not ended', async () => {
    route(() => json(spark({ startsAt: new Date(Date.now() - 20 * MIN).toISOString() })));
    const first = renderAt();
    await screen.findByText('Study jam');
    expect(screen.queryByRole('button', { name: 'Join Spark' })).not.toBeInTheDocument();
    expect(screen.getByText('Joining has closed for this Spark.')).toBeInTheDocument();
    first.unmount();

    route(() => json(spark({ startsAt: new Date(Date.now() - 10 * MIN).toISOString() })));
    renderAt();
    expect(await screen.findByRole('button', { name: 'Join Spark' })).toBeEnabled();
  });

  it('sends one join request on a double click', async () => {
    const d = deferred<Response>();
    const fetchFn = route((url, init) => (init?.method === 'POST' ? (d.promise as unknown as Response) : json(spark())));
    renderAt();
    const btn = await screen.findByRole('button', { name: 'Join Spark' });
    await userEvent.dblClick(btn);
    expect(btn).toBeDisabled();
    expect(fetchFn.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(1);
    await act(async () => { d.resolve(json({ status: 'joined' })); });
  });

  it('shows block errors, and on success reports it and removes the button', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    let blockOk = false;
    route((url) => {
      if (url === '/api/blocks') return blockOk ? json({}, 201) : json({ code: 'x', message: 'Block failed' }, 500);
      return json(spark());
    });
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Block host' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Block failed');

    blockOk = true;
    await userEvent.click(screen.getByRole('button', { name: 'Block host' }));
    expect(await screen.findByText('Host blocked.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Block host' })).not.toBeInTheDocument();
  });

  it('keeps the venue editor open when saving fails', async () => {
    route((url, init) => {
      if (init?.method === 'PATCH') return json({ code: 'x', message: 'Save failed' }, 500);
      return json(spark({ myStatus: 'host', venueText: 'Old', members: [] }));
    });
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit venue' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Save failed')).toBeInTheDocument();
    expect(screen.getByLabelText('Exact venue')).toBeInTheDocument();
  });

  it('never shows Spark 1 under Spark 2 when responses arrive out of order', async () => {
    const d1 = deferred<Response>();
    const d2 = deferred<Response>();
    route((url) => (url === '/api/sparks/s1' ? (d1.promise as unknown as Response) : (d2.promise as unknown as Response)));
    renderAt();
    await userEvent.click(screen.getByText('go2'));
    await act(async () => { d2.resolve(json(spark({ id: 's2', title: 'Second' }))); });
    expect(await screen.findByText('Second')).toBeInTheDocument();
    await act(async () => { d1.resolve(json(spark({ id: 's1', title: 'First' }))); });
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
  });

  it('shows an alert when the first load fails', async () => {
    route(() => json({ code: 'not_found', message: 'Spark not found' }, 404));
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('Spark not found');
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
  });

  it('puts the Join button last in the panel, after Report and Block, so it can rest at the very bottom', async () => {
    route(() => json(spark()));
    renderAt();
    const join = await screen.findByRole('button', { name: 'Join Spark' });
    const report = screen.getByRole('button', { name: 'Report' });
    const block = screen.getByRole('button', { name: 'Block host' });
    // DOCUMENT_POSITION_FOLLOWING (4): `join` comes after the other node
    expect(report.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  describe('chat tab', () => {
    beforeEach(() => localStorage.clear()); // "how far I have read" is remembered per Spark
    const chatBody = (messages: unknown[] = []) => json({ open: true, closedReason: null, messages });
    const msg = (seq: number, userId = 'ann', body = `hello ${seq}`) => ({ id: `m${seq}`, seq, userId, displayName: 'Ann', body, createdAt: new Date().toISOString() });
    const withChat = (detail: object, messages: unknown[] = []) =>
      route((url) => (url.includes('/messages') ? chatBody(messages) : json(detail)));

    it('is for members: guests and strangers see no tabs', async () => {
      withChat(spark({ myStatus: null }));
      renderAt();
      await screen.findByText('Study jam');
      expect(screen.queryByRole('radio', { name: 'Chat' })).not.toBeInTheDocument();
    });

    it('does not even ask for messages when you are not a member', async () => {
      const f = withChat(spark({ myStatus: 'requested' }));
      renderAt();
      await screen.findByText('Study jam');
      expect(f.mock.calls.some(([u]) => String(u).includes('/messages'))).toBe(false);
    });

    it('lets a joined member switch between Details and Chat', async () => {
      withChat(spark({ myStatus: 'joined', venueText: 'Cafe' }), [msg(1)]);
      renderAt();
      await screen.findByText('Study jam');
      await userEvent.click(await screen.findByRole('radio', { name: /^Chat/ }));
      expect(await screen.findByText('hello 1')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
      expect(screen.queryByTestId('venue')).not.toBeInTheDocument(); // details are hidden on the Chat tab
      await userEvent.click(screen.getByRole('radio', { name: 'Details' }));
      expect(screen.getByTestId('venue')).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument();
    });

    it('gives the host the tabs too', async () => {
      withChat(spark({ myStatus: 'host', members: [] }));
      renderAt();
      expect(await screen.findByRole('radio', { name: /^Chat/ })).toBeInTheDocument();
    });

    it('opens on Chat from a link with ?tab=chat (notifications use this)', async () => {
      withChat(spark({ myStatus: 'joined' }), [msg(1)]);
      renderAt('/sparks/s1?tab=chat');
      expect(await screen.findByText('hello 1')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /^Chat/ })).toBeChecked();
    });

    it('shows how many messages from others you have not read on the Chat tab', async () => {
      withChat(spark({ myStatus: 'joined' }), [msg(1), msg(2), msg(3, 'someone-else')]);
      renderAt();
      expect(await screen.findByRole('radio', { name: /^Chat\s+3$/ })).toBeInTheDocument();
    });
  });

  describe('sharing', () => {
    it('offers Share to everyone, and opens the share dialog with the link', async () => {
      route(() => json(spark({ myStatus: null })));
      renderAt();
      await screen.findByText('Study jam');
      await userEvent.click(screen.getByRole('button', { name: 'Share' }));
      expect(await screen.findByRole('heading', { name: 'Share this Spark' })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Link to this Spark' })).toHaveValue(`${window.location.origin}/s/s1`);
    });

    it('opens by itself after a host creates a Spark (?share=1), with a celebration', async () => {
      route(() => json(spark({ myStatus: 'host', members: [] })));
      renderAt('/sparks/s1?share=1');
      expect(await screen.findByRole('heading', { name: 'Your Spark is live' })).toBeInTheDocument();
    });

    it('opens normally for someone else who follows a ?share=1 link', async () => {
      route(() => json(spark({ myStatus: null })));
      renderAt('/sparks/s1?share=1');
      expect(await screen.findByRole('heading', { name: 'Share this Spark' })).toBeInTheDocument();
    });

    it('closes, and does not reopen', async () => {
      route(() => json(spark({ myStatus: 'host', members: [] })));
      renderAt('/sparks/s1?share=1');
      await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('heading', { name: 'Your Spark is live' })).not.toBeInTheDocument();
    });
  });

  describe('add to calendar', () => {
    it('is offered to members, linking to the calendar file', async () => {
      route(() => json(spark({ myStatus: 'joined', venueText: 'Cafe' })));
      renderAt();
      const link = await screen.findByRole('link', { name: 'Add to calendar' });
      expect(link).toHaveAttribute('href', '/api/sparks/s1/calendar.ics');
      expect(link).toHaveAttribute('download');
    });

    it('is not offered to people who are not in', async () => {
      route(() => json(spark({ myStatus: null })));
      renderAt();
      await screen.findByText('Study jam');
      expect(screen.queryByRole('link', { name: 'Add to calendar' })).not.toBeInTheDocument();
    });

    it('is not offered for a cancelled Spark', async () => {
      route(() => json(spark({ myStatus: 'joined', status: 'cancelled' })));
      renderAt();
      await screen.findByText('Study jam');
      expect(screen.queryByRole('link', { name: 'Add to calendar' })).not.toBeInTheDocument();
    });
  });
});
