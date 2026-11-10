import { render, screen } from '@testing-library/react';
import { CapacityBar } from './CapacityBar';

describe('CapacityBar', () => {
  it('shows one segment per seat with the joined ones filled, and a text label', () => {
    const { container } = render(<CapacityBar joined={3} capacity={6} />);
    expect(container.querySelectorAll('.sp-cap__segs i')).toHaveLength(6);
    expect(container.querySelectorAll('.sp-cap__segs i.is-filled')).toHaveLength(3);
    expect(screen.getByRole('img', { name: '3 of 6 joined' })).toBeInTheDocument();
    expect(screen.getByText('3 of 6 joined')).toBeInTheDocument();
  });

  it('marks a full Spark and clamps over-full counts', () => {
    const { container } = render(<CapacityBar joined={9} capacity={4} />);
    expect(container.querySelector('.sp-cap')).toHaveClass('sp-cap--full');
    expect(container.querySelectorAll('.sp-cap__segs i.is-filled')).toHaveLength(4);
    expect(screen.getByRole('img', { name: '4 of 4 joined' })).toBeInTheDocument();
  });

  it('can hide the label for compact rows', () => {
    const { container } = render(<CapacityBar joined={1} capacity={2} compact showLabel={false} />);
    expect(container.querySelector('.sp-cap')).toHaveClass('sp-cap--compact');
    expect(container.querySelector('.sp-cap__label')).not.toBeInTheDocument();
  });
});
