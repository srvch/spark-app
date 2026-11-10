import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { SparkSummary } from '../../format';
import { SparkRow } from './SparkRow';

const base: SparkSummary = {
  id: 's1', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park',
  startsAt: new Date(Date.now() + 42 * 60_000).toISOString(), endsAt: new Date(Date.now() + 102 * 60_000).toISOString(),
  capacity: 6, joinMode: 'approval', joinedCount: 3, lat: 12.97, lng: 77.59, distanceM: 1200,
};

describe('SparkRow', () => {
  it('shows the key facts and links to the detail page', () => {
    render(<MemoryRouter><ul><SparkRow spark={base} index={0} /></ul></MemoryRouter>);
    const link = screen.getByRole('link', { name: /Morning yoga/ });
    expect(link).toHaveAttribute('href', '/sparks/s1');
    expect(screen.getByText('Cubbon Park · 1.2 km')).toBeInTheDocument();
    expect(screen.getByText(/in (41|42) min/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3 of 6 joined' })).toBeInTheDocument();
    expect(screen.getByText('Host approval')).toBeInTheDocument();
  });

  it('marks the selected row and shows Full for a full Spark', () => {
    render(<MemoryRouter><ul><SparkRow spark={{ ...base, joinedCount: 6, joinMode: 'instant' }} index={2} selected /></ul></MemoryRouter>);
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Full')).toBeInTheDocument();
    expect(screen.queryByText('Host approval')).not.toBeInTheDocument();
  });

  it('staggers entrance by row index', () => {
    const { container } = render(<MemoryRouter><ul><SparkRow spark={base} index={3} /></ul></MemoryRouter>);
    expect((container.querySelector('li') as HTMLElement).style.getPropertyValue('--i')).toBe('3');
  });

  it('shows my status instead of distance on My Sparks rows', () => {
    const { distanceM: _d, ...rest } = base;
    render(<MemoryRouter><ul><SparkRow spark={{ ...rest, myStatus: 'requested' }} index={0} /></ul></MemoryRouter>);
    expect(screen.getByText('Cubbon Park · Requested')).toBeInTheDocument();
  });

  it('reports hover and focus so the map can highlight its pin', async () => {
    const onHover = vi.fn();
    render(<MemoryRouter><ul><SparkRow spark={base} index={0} onHover={onHover} /></ul></MemoryRouter>);
    const li = screen.getByRole('listitem');
    fireEvent.mouseEnter(li);
    expect(onHover).toHaveBeenLastCalledWith('s1');
    fireEvent.mouseLeave(li);
    expect(onHover).toHaveBeenLastCalledWith(null);
  });
});
