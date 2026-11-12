import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Segmented } from './Segmented';

const OPTIONS = [
  { value: 'instant', label: 'Anyone joins' },
  { value: 'approval', label: 'I approve' },
];

describe('Segmented', () => {
  it('is a labelled radio group exposing the checked option', () => {
    render(<Segmented label="Joining" value="approval" options={OPTIONS} onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Joining' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'I approve' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Anyone joins' })).toHaveAttribute('aria-checked', 'false');
  });

  it('reports a click on an option', async () => {
    const onChange = vi.fn();
    render(<Segmented label="Joining" value="instant" options={OPTIONS} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'I approve' }));
    expect(onChange).toHaveBeenCalledWith('approval');
  });

  it('moves the selection with the arrow keys (roving tabindex)', async () => {
    const onChange = vi.fn();
    render(<Segmented label="Joining" value="instant" options={OPTIONS} onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Anyone joins' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'I approve' })).toHaveAttribute('tabindex', '-1');
    screen.getByRole('radio', { name: 'Anyone joins' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('approval');
  });

  it('wraps around at the ends', async () => {
    const onChange = vi.fn();
    render(<Segmented label="Joining" value="instant" options={OPTIONS} onChange={onChange} />);
    screen.getByRole('radio', { name: 'Anyone joins' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('approval');
  });

  it('shows a count badge on an option when there is something new', () => {
    render(<Segmented label="Sections" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Details' }, { value: 'b', label: 'Chat', badge: 3 }]} />);
    expect(screen.getByRole('radio', { name: /^Chat\s+3$/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Details' })).toBeInTheDocument();
  });

  it('shows no badge for zero', () => {
    render(<Segmented label="Sections" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Details' }, { value: 'b', label: 'Chat', badge: 0 }]} />);
    expect(screen.getByRole('radio', { name: 'Chat' })).toBeInTheDocument();
  });
});
