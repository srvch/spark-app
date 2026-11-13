import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { FeedbackDialog } from './FeedbackDialog';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());

describe('FeedbackDialog', () => {
  it('sends a bug report with the kind and the screen it came from', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ ok: true }, 201));
    vi.stubGlobal('fetch', fetchFn);
    render(<MemoryRouter initialEntries={['/inbox']}><FeedbackDialog kind="bug" open onOpenChange={() => {}} /></MemoryRouter>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Map freezes');
    await userEvent.type(screen.getByRole('textbox', { name: 'Details' }), 'It freezes when I pan quickly.');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(screen.getByText(/We will look into it/)).toBeInTheDocument());
    expect(JSON.parse(String(fetchFn.mock.calls[0][1].body))).toEqual({ kind: 'bug', title: 'Map freezes', body: 'It freezes when I pan quickly.', page: '/inbox' });
  });
});
