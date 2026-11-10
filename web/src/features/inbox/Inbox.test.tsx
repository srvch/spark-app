import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Inbox } from './Inbox';
import * as push from '../../push';
import { __resetPushKeyCache } from '../../push';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const empty = { unread: 0, items: [] };

afterEach(() => {
  __resetPushKeyCache(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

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
      .mockResolvedValueOnce(json(empty))
      .mockResolvedValueOnce(json({ ok: true })));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument();
  });

  it('shows the install hint and no button when push is unsupported', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText(/no notifications yet/i)).toBeInTheDocument();
    expect(screen.getByText(/add Spark to your Home Screen/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /enable notifications/i })).not.toBeInTheDocument();
  });

  it('shows the enable button when push is supported', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    vi.spyOn(push, 'pushSupported').mockReturnValue(true);
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /enable notifications/i })).toBeInTheDocument();
    expect(screen.queryByText(/add Spark to your Home Screen/i)).not.toBeInTheDocument();
    await screen.findByText(/no notifications yet/i);
  });

  async function clickEnable(result: Awaited<ReturnType<typeof push.enablePush>> | Error) {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    vi.spyOn(push, 'pushSupported').mockReturnValue(true);
    const spy = vi.spyOn(push, 'enablePush');
    if (result instanceof Error) spy.mockRejectedValue(result); else spy.mockResolvedValue(result);
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    await screen.findByText(/no notifications yet/i);
    await userEvent.click(screen.getByRole('button', { name: /enable notifications/i }));
  }

  it('shows an alert when enabling fails', async () => {
    await clickEnable(new Error('boom'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not turn on notifications. Please try again.');
    expect(screen.getByRole('button', { name: /enable notifications/i })).toBeEnabled();
  });

  it('shows the denied message', async () => {
    await clickEnable('denied');
    expect(await screen.findByText('Notifications are blocked in your browser settings.')).toBeInTheDocument();
  });

  it('shows the unavailable message', async () => {
    await clickEnable('unavailable');
    expect(await screen.findByText("Notifications aren't available right now.")).toBeInTheDocument();
  });

  it('shows the install hint when enabling reports unsupported', async () => {
    await clickEnable('unsupported');
    expect(await screen.findByText(/add Spark to your Home Screen/i)).toBeInTheDocument();
  });

  it('hides the button and confirms once enabled', async () => {
    await clickEnable('enabled');
    expect(await screen.findByRole('status')).toHaveTextContent('Notifications are on.');
    expect(screen.queryByRole('button', { name: /enable notifications/i })).not.toBeInTheDocument();
  });

  it('disables the button while enabling', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    vi.spyOn(push, 'pushSupported').mockReturnValue(true);
    let resolve!: (v: 'enabled') => void;
    vi.spyOn(push, 'enablePush').mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    await screen.findByText(/no notifications yet/i);
    await userEvent.click(screen.getByRole('button', { name: /enable notifications/i }));
    expect(screen.getByRole('button', { name: /enable notifications/i })).toBeDisabled();
    resolve('enabled');
    await screen.findByRole('status');
  });

  it('still shows the list with no alert when mark-read fails', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json({ unread: 1, items: [{ id: 'n1', type: 't', title: 'Hello there', sparkId: null, read: false, createdAt: new Date().toISOString() }] }))
      .mockResolvedValueOnce(json({ message: 'nope' }, 500)));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByText('Hello there')).toBeInTheDocument();
    await waitFor(() => expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an alert when the list fails to load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json({ message: 'Server exploded' }, 500)));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
  });

  const keyRequests = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === '/api/push/public-key');

  it('prefetches the VAPID key once on mount when push is supported', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    vi.spyOn(push, 'pushSupported').mockReturnValue(true);
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    await screen.findByText(/no notifications yet/i);
    await waitFor(() => expect(keyRequests()).toHaveLength(1));
  });

  it('does not request the VAPID key when push is unsupported', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json(empty)));
    render(<MemoryRouter><Inbox /></MemoryRouter>);
    await screen.findByText(/no notifications yet/i);
    expect(keyRequests()).toHaveLength(0);
  });
});
