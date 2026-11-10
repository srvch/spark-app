import { render, screen } from '@testing-library/react';
import { Badge } from './Badge';

describe('Badge', () => {
  it('renders the tone class and text', () => {
    render(<Badge tone="soon">in 42 min</Badge>);
    expect(screen.getByText('in 42 min').closest('.sp-badge')).toHaveClass('sp-badge--soon');
  });

  it('defaults to muted and can show an icon', () => {
    const { container } = render(<Badge icon="check">Joined</Badge>);
    expect(container.querySelector('.sp-badge')).toHaveClass('sp-badge--muted');
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
