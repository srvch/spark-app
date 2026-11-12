import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';
import { setViewport } from '../../test/matchMedia';
import { ShellContext } from '../shell/ShellContext';
import type { BrowseState } from './useBrowseState';
import { BrowsePanel } from './BrowsePanel';

const spark = (id: string, title: string): SparkSummary => ({
  id, title, category: 'study', areaLabel: 'Indiranagar', startsAt: new Date(Date.now() + 3_600_000).toISOString(),
  endsAt: new Date(Date.now() + 7_200_000).toISOString(), capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.6, distanceM: 500,
});

function state(over: Partial<BrowseState> = {}): BrowseState {
  return {
    center: { lat: 12.97, lng: 77.59 }, place: { name: 'Bengaluru', lat: 12.97, lng: 77.59 }, setPlace: vi.fn(), centreOnMe: vi.fn(), userLocation: null,
    locationDenied: false, category: '', setCategory: vi.fn(), when: 'any', setWhen: vi.fn(), verifiedOnly: false, setVerifiedOnly: vi.fn(), query: '', setQuery: vi.fn(),
    sparks: [], visibleSparks: [], loading: false, error: '', radiusKm: 5, setRadiusKm: vi.fn(), hoveredId: null, setHoveredId: vi.fn(), scope: 'nearby', setScope: vi.fn(), ...over,
  };
}

function panel(s: BrowseState) {
  return (
    <MemoryRouter>
      <ShellContext.Provider value={s}>
        <BrowsePanel />
      </ShellContext.Provider>
    </MemoryRouter>
  );
}

afterEach(() => {
  act(() => setViewport({ width: 1280 }));
});

describe('BrowsePanel (desktop)', () => {
  it('lists Sparks and shows the heading', () => {
    render(panel(state({ sparks: [spark('a', 'Morning yoga')], visibleSparks: [spark('a', 'Morning yoga')] })));
    expect(screen.getByRole('heading', { name: 'Sparks near you' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toBeInTheDocument();
  });

  it('shows skeleton rows while loading the first time, an empty state otherwise, and errors', () => {
    const { container, rerender } = render(panel(state({ loading: true })));
    expect(container.querySelectorAll('.sp-skel').length).toBeGreaterThan(0);
    rerender(panel(state()));
    expect(screen.getByText('No Sparks nearby yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create Spark/ })).toHaveAttribute('href', '/create');
    rerender(panel(state({ error: 'Network error. Check your connection and try again.' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Network error');
  });

  it('filters by category and reports the search query', async () => {
    const s = state();
    render(panel(s));
    const category = screen.getByRole('combobox', { name: /Category/ });
    expect(category).toHaveTextContent('All categories');
    await userEvent.click(category);
    await userEvent.click(screen.getByRole('option', { name: 'Study' }));
    expect(s.setCategory).toHaveBeenCalledWith('study');
    await userEvent.click(category);
    await userEvent.click(screen.getByRole('option', { name: 'All categories' }));
    expect(s.setCategory).toHaveBeenCalledWith('');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search Sparks' }), 'y');
    expect(s.setQuery).toHaveBeenCalledWith('y');
  });

  it('shows the current place in the header', () => {
    render(panel(state({ place: { name: 'Paris', lat: 48.85, lng: 2.35 } })));
    expect(screen.getByText(/Live · Paris/)).toBeInTheDocument();
  });

  it('finds a place from the search bar and moves the map there', async () => {
    const f = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ name: 'Paris', label: 'Paris, Île-de-France, France', lat: 48.8566, lng: 2.3522 }]), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', f);
    const setPlace = vi.fn();
    const setQuery = vi.fn();
    render(panel(state({ setPlace, setQuery, query: 'paris' })));
    await userEvent.click(screen.getByRole('searchbox', { name: 'Search Sparks' }));
    await userEvent.click(screen.getByRole('button', { name: /Find a place called “paris”/ }));
    expect(String(f.mock.calls[0][0])).toContain('/api/geocode/search?q=paris');
    await userEvent.click(await screen.findByRole('option', { name: /Paris, Île-de-France, France/ }));
    expect(setPlace).toHaveBeenCalledWith({ name: 'Paris', label: 'Paris, Île-de-France, France', lat: 48.8566, lng: 2.3522 });
    expect(setQuery).toHaveBeenCalledWith('');
  });

  it('offers Use my location, and explains when location is off', async () => {
    const centreOnMe = vi.fn();
    const { rerender } = render(panel(state({ centreOnMe })));
    await userEvent.click(screen.getByRole('searchbox', { name: 'Search Sparks' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(centreOnMe).toHaveBeenCalled();
    rerender(panel(state({ locationDenied: true })));
    expect(screen.getByText(/Location is off/)).toBeInTheDocument();
  });
});

describe('BrowsePanel scope', () => {
  it('switches between Nearby and My Sparks and shows a tailored empty state', async () => {
    const setScope = vi.fn();
    const { rerender } = render(panel(state({ setScope })));
    await userEvent.click(screen.getByRole('radio', { name: 'My Sparks' }));
    expect(setScope).toHaveBeenCalledWith('mine');
    rerender(panel(state({ scope: 'mine', setScope })));
    expect(screen.getByText("You haven't joined any Sparks yet")).toBeInTheDocument();
  });
});

describe('BrowsePanel empty search', () => {
  it('explains a text search with no matches instead of claiming nothing is nearby', () => {
    render(panel(state({ query: 'london' })));
    expect(screen.getByText('No Sparks match “london”')).toBeInTheDocument();
    expect(screen.queryByText('No Sparks nearby yet')).not.toBeInTheDocument();
  });
});

describe('BrowsePanel radius', () => {
  it('shows a Distance picker for Nearby with the current value, and reports a change', async () => {
    const setRadiusKm = vi.fn();
    render(panel(state({ setRadiusKm })));
    const distance = screen.getByRole('combobox', { name: /Distance/ });
    expect(distance).toHaveTextContent('5 km');
    await userEvent.click(distance);
    await userEvent.click(screen.getByRole('option', { name: '1 km' }));
    expect(setRadiusKm).toHaveBeenCalledWith(1);
  });

  it('hides the Distance picker on My Sparks', () => {
    render(panel(state({ scope: 'mine' })));
    expect(screen.queryByRole('combobox', { name: /Distance/ })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Category/ })).toBeInTheDocument();
  });
});

describe('BrowsePanel (phone)', () => {
  it('leaves filters to the floating top bar and only renders the list', () => {
    setViewport({ width: 390 });
    render(panel(state({ sparks: [spark('a', 'Morning yoga')], visibleSparks: [spark('a', 'Morning yoga')] })));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toBeInTheDocument();
    expect(screen.getByText('1 Spark near you')).toBeInTheDocument();
  });
});

describe('BrowsePanel location note on phones', () => {
  beforeEach(() => act(() => setViewport({ width: 390 })));

  it('puts the "Location is off" note in the sheet with a button that uses my location', async () => {
    const centreOnMe = vi.fn();
    render(panel(state({ locationDenied: true, centreOnMe })));
    expect(screen.getByText(/Location is off/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(centreOnMe).toHaveBeenCalled();
  });

  it('says nothing about location when it is on', () => {
    render(panel(state({ locationDenied: false })));
    expect(screen.queryByText(/Location is off/)).not.toBeInTheDocument();
  });

  it('keeps the floating controls over the map to just search and the two pickers', () => {
    render(panel(state({ locationDenied: true })));
    // the floating filters are rendered by AppShell on phones; the panel itself must not duplicate the note there
    expect(screen.getAllByText(/Location is off/)).toHaveLength(1);
  });
});
