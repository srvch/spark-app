import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { SparkChatPage } from './SparkChatPage';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stub(myStatus: string | null, messages: unknown[] = []) {
  const fn = vi.fn(async (url: string) =>
    url.includes('/chat/members')
      ? json({ members: [
          { userId: 'ann', displayName: 'Ann', isHost: true, verified: true, isMe: false },
          { userId: 'me', displayName: 'Me', isHost: false, verified: false, isMe: true },
        ] })
      : url.includes('/messages')
        ? json({ open: true, closedReason: null, messages })
        : json({ id: 's1', title: 'Board games', myStatus }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

function renderAt() {
  return render(
    <MemoryRouter initialEntries={['/sparks/s1/chat']}>
      <Routes>
        <Route path="/sparks/:id/chat" element={<SparkChatPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SparkChatPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the Spark name and its messages on its own screen', async () => {
    stub('joined', [{ id: 'm1', seq: 1, userId: 'ann', displayName: 'Ann', body: 'Meet at 6?', createdAt: new Date().toISOString() }]);
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Board games' })).toBeInTheDocument();
    expect(await screen.findByText('Meet at 6?')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
  });

  it('lists who is in the Spark, with the host and verified marks', async () => {
    stub('joined');
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: '2 in this Spark' }));
    const list = screen.getByRole('list', { name: 'People in this Spark' });
    expect(list).toHaveTextContent('Ann');
    expect(list).toHaveTextContent('Host');
    expect(list).toHaveTextContent('Verified');
    expect(list).toHaveTextContent('You');
  });

  it('lets a member report someone else\'s message', async () => {
    stub('joined', [{ id: 'm9', seq: 1, userId: 'ann', displayName: 'Ann', body: 'Come late please', createdAt: new Date().toISOString() }]);
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Report' }));
    expect(await screen.findByRole('heading', { name: 'Report a message from Ann' })).toBeInTheDocument();
  });

  it('does not open for people who are not in the Spark', async () => {
    stub('requested');
    renderAt();
    expect(await screen.findByText('Only people in this Spark can open its chat.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument();
  });
});
