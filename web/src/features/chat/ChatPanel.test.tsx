import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { ChatPanel, type ChatView } from './ChatPanel';
import type { UiMessage } from './useChat';

const at = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();
const m = (seq: number, over: Partial<UiMessage> = {}): UiMessage => ({
  id: `id${seq}`, seq, userId: 'ann', displayName: 'Ann', body: `message ${seq}`, createdAt: at(10 - seq), ...over,
});

function view(over: Partial<ChatView> = {}): ChatView {
  return { messages: [], open: true, closedReason: null, loading: false, forbidden: false, unread: 0, send: vi.fn().mockResolvedValue(undefined), retry: vi.fn(), ...over };
}
const show = (chat: ChatView) => render(<ChatPanel chat={chat} meId="me" />);

describe('ChatPanel', () => {
  it('tells people who can see the chat, and invites the first message', () => {
    show(view());
    expect(screen.getByText(/Only people in this Spark can see this chat/)).toBeInTheDocument();
    expect(screen.getByText(/No messages yet/)).toBeInTheDocument();
  });

  it('shows other people with their name and mine without one, in a live log', () => {
    show(view({ messages: [m(1), m(2, { userId: 'me', displayName: 'Me', body: 'on my way' })] }));
    expect(screen.getByRole('log', { name: 'Chat messages' })).toBeInTheDocument();
    expect(screen.getByText('message 1')).toBeInTheDocument();
    expect(screen.getByText(/^Ann ·/)).toBeInTheDocument();
    expect(screen.getByText('on my way')).toBeInTheDocument();
    expect(screen.queryByText(/^Me ·/)).not.toBeInTheDocument();
    expect(screen.getByText('on my way').closest('li')).toHaveClass('sp-chat__msg--mine');
    expect(screen.getByText('message 1').closest('li')).toHaveClass('sp-chat__msg--other');
  });

  it('puts a run of messages from one person under a single name', () => {
    show(view({ messages: [m(1), m(2), m(3)] }));
    expect(screen.getAllByText(/^Ann ·/)).toHaveLength(1);
  });

  it('starts a new name header when the speaker changes or after a long pause', () => {
    show(view({ messages: [m(1), m(2, { userId: 'bob', displayName: 'Bob' }), m(3, { createdAt: at(0) }), m(4, { createdAt: at(0) })] }));
    expect(screen.getAllByText(/^Ann ·/)).toHaveLength(2); // Ann, then Bob, then Ann again
    expect(screen.getAllByText(/^Bob ·/)).toHaveLength(1);
  });

  it('separates days', () => {
    const old = new Date('2025-01-06T10:00:00Z').toISOString();
    show(view({ messages: [m(1, { createdAt: old }), m(2, { createdAt: at(1) })] }));
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.getByText(/6 Jan 2025/)).toBeInTheDocument();
  });

  describe('composer', () => {
    it('sends on Enter and clears the box, but Shift+Enter makes a new line', async () => {
      const chat = view();
      show(chat);
      const box = screen.getByRole('textbox', { name: 'Message' });
      await userEvent.type(box, 'line one{Shift>}{Enter}{/Shift}line two');
      expect(chat.send).not.toHaveBeenCalled();
      expect(box).toHaveValue('line one\nline two');
      await userEvent.type(box, '{Enter}');
      expect(chat.send).toHaveBeenCalledWith('line one\nline two');
      expect(box).toHaveValue('');
    });

    it('has a send button that is off until there is something to send', async () => {
      const chat = view();
      show(chat);
      const send = screen.getByRole('button', { name: 'Send message' });
      expect(send).toBeDisabled();
      await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), '   ');
      expect(send).toBeDisabled();
      await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'hi');
      await userEvent.click(send);
      expect(chat.send).toHaveBeenCalledWith('   hi');
    });

    it('limits a message to 500 characters', () => {
      show(view());
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveAttribute('maxlength', '500');
    });
  });

  describe('delivery state', () => {
    it('marks a message that is still sending', () => {
      show(view({ messages: [m(1, { userId: 'me', status: 'sending', localId: 'l1' })] }));
      expect(screen.getByText('message 1').closest('li')).toHaveClass('is-sending');
    });

    it('offers a retry for a message that failed, keeping its text', async () => {
      const chat = view({ messages: [m(1, { userId: 'me', status: 'failed', localId: 'l1' })] });
      show(chat);
      expect(screen.getByText('message 1')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /Retry/ }));
      expect(chat.retry).toHaveBeenCalledWith('l1');
    });
  });

  describe('when chat is closed', () => {
    it.each([
      ['ended', 'Chat has closed'],
      ['cancelled', 'This Spark was cancelled'],
    ] as const)('replaces the composer when %s', (reason, text) => {
      show(view({ open: false, closedReason: reason, messages: [m(1)] }));
      expect(screen.getByRole('status')).toHaveTextContent(text);
      expect(screen.queryByRole('textbox', { name: 'Message' })).not.toBeInTheDocument();
      expect(screen.getByText('message 1')).toBeInTheDocument(); // still readable
    });
  });

  it('shows a loading state before the first messages arrive', () => {
    show(view({ loading: true }));
    expect(screen.getByRole('log')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText(/No messages yet/)).not.toBeInTheDocument();
  });
});
