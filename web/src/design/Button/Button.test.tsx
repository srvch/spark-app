import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Button, buttonClass } from './Button';
import { LinkButton } from './LinkButton';

describe('Button', () => {
  it('renders a primary medium button by default and defaults type=button', () => {
    render(<Button>Join Spark</Button>);
    const b = screen.getByRole('button', { name: 'Join Spark' });
    expect(b).toHaveClass('sp-btn', 'sp-btn--primary', 'sp-btn--md');
    expect(b).toHaveAttribute('type', 'button');
  });

  it('calls onClick and is blocked while loading', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Button onClick={onClick} loading>Go</Button>);
    const b = screen.getByRole('button', { name: 'Go' });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('aria-busy', 'true');
  });

  it('renders a leading icon', () => {
    const { container } = render(<Button icon="plus">Create</Button>);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('buttonClass composes variant, size and extra classes', () => {
    expect(buttonClass('ghost', 'sm', 'x')).toBe('sp-btn sp-btn--ghost sp-btn--sm x');
  });

  it('LinkButton renders an anchor with button styling', () => {
    render(<MemoryRouter><LinkButton to="/create" icon="plus">Create Spark</LinkButton></MemoryRouter>);
    const a = screen.getByRole('link', { name: 'Create Spark' });
    expect(a).toHaveAttribute('href', '/create');
    expect(a).toHaveClass('sp-btn', 'sp-btn--primary');
  });
});
