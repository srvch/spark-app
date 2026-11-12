import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Toggle } from './Toggle';

describe('Toggle', () => {
  it('is a labelled switch that reports its new state', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Reminders" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Reminders' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('shows on, and turns off', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Reminders" checked onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Reminders' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('works from the keyboard (Space)', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Reminders" checked={false} onChange={onChange} />);
    screen.getByRole('switch').focus();
    await userEvent.keyboard(' ');
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('can be disabled, and shows a hint', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Reminders" hint="Before a Spark starts" checked disabled onChange={onChange} />);
    await userEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('Before a Spark starts')).toBeInTheDocument();
  });
});
