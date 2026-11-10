import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { PillSelect } from './PillSelect';

const nums = [
  { value: 1, label: '1 km' },
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' },
];

function setup(onChange = vi.fn(), value: number = 3) {
  render(
    <div>
      <PillSelect label="Distance" value={value} options={nums} onChange={onChange} />
      <button>outside</button>
    </div>,
  );
  return { onChange, box: screen.getByRole('combobox', { name: /Distance/ }) };
}

describe('PillSelect', () => {
  it('shows the label and current value, with the list closed', () => {
    const { box } = setup();
    expect(box).toHaveTextContent('Distance');
    expect(box).toHaveTextContent('3 km');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens a listbox with the current value selected, and reports a click with its original type', async () => {
    const { onChange, box } = setup();
    await userEvent.click(box);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('option', { name: '3 km' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('option', { name: '5 km' }));
    expect(onChange).toHaveBeenCalledWith(5);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('works from the keyboard: arrows move, Enter chooses, Escape closes', async () => {
    const { onChange, box } = setup();
    box.focus();
    await userEvent.keyboard('{ArrowDown}'); // opens on the current value (3)
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await userEvent.keyboard('{ArrowUp}{Enter}'); // → 1
    expect(onChange).toHaveBeenCalledWith(1);
    expect(box).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('closes when clicking elsewhere', async () => {
    const { box } = setup();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
