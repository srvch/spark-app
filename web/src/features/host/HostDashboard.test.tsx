import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { HostDashboard } from './HostDashboard';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('HostDashboard', () => {
  it('shows each upcoming Spark with requests, waitlist and check-ins, and a repeating Spark history', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
      upcoming: [{ id: 's1', title: 'Badminton', startsAt: new Date(Date.now() + 3_600_000).toISOString(), capacity: 6, joined: 4, requested: 1, waiting: 2, checkedIn: 3 }],
      series: [{ id: 'r1', title: 'Weekly run', active: true, remaining: 3, occurrences: [{ id: 'o1', startsAt: '2026-11-05T12:00:00Z', joined: 5, checkedIn: 4 }] }],
    })));
    render(<MemoryRouter><HostDashboard /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Badminton' })).toBeInTheDocument();
    expect(screen.getByText('4 of 6 joined')).toBeInTheDocument();
    expect(screen.getByText('Waitlist')).toBeInTheDocument();
    expect(screen.getByText('3 more to come')).toBeInTheDocument();
    expect(screen.getByLabelText(/4 of 5 checked in/)).toBeInTheDocument();
  });

  it('says so when there is nothing scheduled', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ upcoming: [], series: [] })));
    render(<MemoryRouter><HostDashboard /></MemoryRouter>);
    expect(await screen.findByText(/Nothing scheduled/)).toBeInTheDocument();
  });
});
