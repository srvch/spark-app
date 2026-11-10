import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Chip } from './Chip';

describe('Chip', () => {
  it('is a toggle button when clickable, exposing pressed state', async () => {
    const onClick = vi.fn();
    render(<Chip selected onClick={onClick}>Study</Chip>);
    const b = screen.getByRole('button', { name: 'Study' });
    expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(b).toHaveClass('sp-chip--on');
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalled();
  });

  it('is a plain span without onClick', () => {
    render(<Chip>Fitness</Chip>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Fitness').closest('.sp-chip')).toBeInTheDocument();
  });

  it('applies the category colour variable', () => {
    const { container } = render(<Chip category="study">Study</Chip>);
    const el = container.querySelector('.sp-chip') as HTMLElement;
    expect(el.style.getPropertyValue('--cat')).toBe('var(--cat-study)');
    expect(el).toHaveClass('sp-chip--cat');
  });
});
