import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { BrowseViewToggle, snapForView } from './BrowseView';

describe('snapForView', () => {
  it('maps the three views to the sheet heights', () => {
    expect(snapForView('map')).toBe('peek');
    expect(snapForView('split')).toBe('half');
    expect(snapForView('list')).toBe('full');
  });
});

describe('BrowseViewToggle', () => {
  it('offers Map, Split and List, and reports the one picked', async () => {
    const onChange = vi.fn();
    render(<BrowseViewToggle value="split" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: 'Split' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(onChange).toHaveBeenCalledWith('list');
  });
});
