import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareDialog } from './ShareDialog';

const spark = { id: 'abc-123', title: 'Board games' };
const show = (props: Partial<React.ComponentProps<typeof ShareDialog>> = {}) => {
  const onOpenChange = vi.fn();
  render(<ShareDialog open onOpenChange={onOpenChange} spark={spark} {...props} />);
  return onOpenChange;
};
const url = `${window.location.origin}/s/abc-123`;

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  delete (navigator as any).share;
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

describe('ShareDialog', () => {
  it('shows the link to share', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Share this Spark' })).toBeInTheDocument();
    expect(screen.getByText(/Board games/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Link to this Spark' })).toHaveValue(url);
    expect(screen.getByRole('textbox', { name: 'Link to this Spark' })).toHaveAttribute('readonly');
  });

  it('celebrates a Spark that was just created', () => {
    show({ justCreated: true });
    expect(screen.getByRole('heading', { name: 'Your Spark is live' })).toBeInTheDocument();
  });

  it('copies the link and says so for two seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(url);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await act(async () => void (await vi.advanceTimersByTimeAsync(2100)));
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('opens WhatsApp with a ready message, in a new tab, without leaking the opener', () => {
    show();
    const a = screen.getByRole('link', { name: 'WhatsApp' });
    expect(a.getAttribute('href')!.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(a.getAttribute('href')!)).toContain(url);
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
  });

  it('offers the phone\'s own share sheet only where it exists', async () => {
    const { unmount } = render(<ShareDialog open onOpenChange={() => {}} spark={spark} />);
    expect(screen.queryByRole('button', { name: /More/ })).not.toBeInTheDocument();
    unmount();
    const share = vi.fn().mockResolvedValue(undefined);
    (navigator as any).share = share;
    show();
    await userEvent.click(screen.getByRole('button', { name: /More/ }));
    expect(share).toHaveBeenCalledWith({ title: 'Board games · Spark', text: 'Join me at "Board games" on Spark', url });
  });

  it('is quiet when the user cancels the share sheet', async () => {
    (navigator as any).share = vi.fn().mockRejectedValue(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
    show();
    await userEvent.click(screen.getByRole('button', { name: /More/ }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes', async () => {
    const onOpenChange = show();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
