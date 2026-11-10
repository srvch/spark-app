import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Modal } from './Modal';

describe('Modal', () => {
  it('renders an accessible dialog named by its title, with its content', () => {
    render(<Modal open onOpenChange={() => {}} title="Create a Spark" variant="dialog"><p>form here</p></Modal>);
    const dialog = screen.getByRole('dialog', { name: 'Create a Spark' });
    expect(dialog).toHaveClass('sp-dialog');
    expect(dialog).toHaveTextContent('form here');
  });

  it('uses the drawer styling for the drawer variant', () => {
    render(<Modal open onOpenChange={() => {}} title="Inbox" variant="drawer"><p>list</p></Modal>);
    expect(screen.getByRole('dialog', { name: 'Inbox' })).toHaveClass('sp-drawer');
  });

  it('closes on Escape and via the close button', async () => {
    const onOpenChange = vi.fn();
    render(<Modal open onOpenChange={onOpenChange} title="Inbox" variant="drawer"><p>list</p></Modal>);
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders nothing when closed', () => {
    render(<Modal open={false} onOpenChange={() => {}} title="Inbox" variant="drawer"><p>list</p></Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves focus into the dialog when opened', () => {
    render(<Modal open onOpenChange={() => {}} title="Create a Spark" variant="dialog"><button>First</button></Modal>);
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
  });
});
