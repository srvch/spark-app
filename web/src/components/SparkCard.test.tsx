import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SparkCard } from './SparkCard';

const spark = {
  id: 's1', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park',
  startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(),
  capacity: 6, joinMode: 'approval', joinedCount: 2, lat: 12.97, lng: 77.59, distanceM: 1200,
};

describe('SparkCard', () => {
  it('shows the key facts and links to the detail page', () => {
    render(<MemoryRouter><SparkCard spark={spark} /></MemoryRouter>);
    expect(screen.getByText('Morning yoga')).toBeInTheDocument();
    expect(screen.getByText(/Cubbon Park/)).toBeInTheDocument();
    expect(screen.getByText('1.2 km')).toBeInTheDocument();
    expect(screen.getByText('2/6 joined')).toBeInTheDocument();
    expect(screen.getByText('Fitness')).toBeInTheDocument();
    expect(screen.getByText(/approval/i)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/sparks/s1');
  });

  it('marks a full Spark', () => {
    render(<MemoryRouter><SparkCard spark={{ ...spark, joinedCount: 6 }} /></MemoryRouter>);
    expect(screen.getByText(/full/i)).toBeInTheDocument();
  });
});
