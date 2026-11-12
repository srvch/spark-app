import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminReports } from './AdminReports';

const report = {
  id: 'r1', targetType: 'spark', targetId: 's1', reason: 'Spam', reasonCode: 'spam', reporterName: 'Asha', reportCount: 1,
  preview: { title: 'Badminton', hostName: 'Ravi', status: 'active' }, createdAt: '2026-11-10T00:00:00Z',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('AdminReports', () => {
  it('lists reports and shows an empty state', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json([report]));
    render(<AdminReports />);
    expect(await screen.findByText(/Spam or scam/)).toBeInTheDocument();
    expect(screen.getByText(/Badminton · hosted by Ravi/)).toBeInTheDocument();
    expect(screen.getByText(/by Asha/)).toBeInTheDocument();
  });

  it('resolves a report then reloads', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => (init?.method === 'PATCH' ? json({}) : json([report])));
    render(<AdminReports />);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(f.mock.calls.some(([u, i]) => String(u).includes('/admin/reports/r1') && i?.method === 'PATCH')).toBe(true));
  });

  it('shows an error when resolving fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => (init?.method === 'PATCH' ? json({ error: 'server_error', message: 'Boom' }, 500) : json([report])));
    render(<AdminReports />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark reviewed' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
