import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { MotionRoot } from '../../lib/MotionRoot';
import { setViewport } from '../../test/matchMedia';

vi.mock('../map/MapCanvas', () => ({
  MapCanvas: (p: { sparks: { id: string }[]; selectedId?: string | null; onSelect: (id: string) => void }) => (
    <div data-testid="map" data-selected={p.selectedId ?? ''}>
      {p.sparks.map((s) => (
        <button key={s.id} onClick={() => p.onSelect(s.id)}>{`pin ${s.id}`}</button>
      ))}
    </div>
  ),
}));

import { AppShell } from './AppShell';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const spark = { id: 'a', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park', startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(), capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.59, distanceM: 400 };

function renderShell(path = '/') {
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.includes('/notifications') ? json({ items: [], unread: 2 }) : json([spark]))));
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
  return render(
    <MotionRoot>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<p>browse outlet</p>} />
            <Route path="create" element={<p>create outlet</p>} />
            <Route path="inbox" element={<p>inbox outlet</p>} />
            <Route path="sparks/:id" element={<p>detail outlet</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </MotionRoot>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setViewport({ width: 1280 }));
});

describe('AppShell', () => {
  it('desktop: persistent map, side panel with the outlet, top actions', async () => {
    renderShell('/');
    expect(screen.getByTestId('map')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Sparks' })).toHaveTextContent('browse outlet');
    expect(screen.getByRole('link', { name: /Create Spark/ })).toHaveAttribute('href', '/create');
    expect(await screen.findByRole('link', { name: /Inbox/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sparks' })).not.toBeInTheDocument();
  });

  it('phone: bottom sheet with the outlet, floating filters and a tab bar', () => {
    setViewport({ width: 390 });
    renderShell('/');
    const sheet = screen.getByRole('region', { name: 'Sparks' });
    expect(sheet).toHaveAttribute('data-snap', 'half');
    expect(sheet).toHaveTextContent('browse outlet');
    expect(screen.getByRole('searchbox', { name: 'Search Sparks' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Main' });
    expect(tabs).toHaveTextContent('Explore');
    expect(tabs).toHaveTextContent('Create');
    expect(tabs).toHaveTextContent('Inbox');
  });

  it('phone: other routes are full screens with their own title bar, and no map, sheet or filters', () => {
    setViewport({ width: 390 });
    renderShell('/create');
    expect(screen.getByRole('region', { name: 'New Spark' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sparks' })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByTestId('map')).not.toBeInTheDocument();
  });

  it('selecting a map pin navigates to the Spark and marks it selected', async () => {
    renderShell('/');
    await userEvent.click(await screen.findByRole('button', { name: 'pin a' }));
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Sparks' })).toHaveTextContent('detail outlet'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-selected', 'a');
  });

  it('desktop: /create opens a dialog over the still-visible browse panel, and closing returns to the list', async () => {
    renderShell('/create');
    const dialog = await screen.findByRole('dialog', { name: 'Create a Spark' });
    expect(dialog).toHaveTextContent('create outlet');
    expect(screen.getByText('Sparks near you')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('complementary', { name: 'Sparks' })).toHaveTextContent('browse outlet');
  });

  it('desktop: /inbox opens as a drawer', async () => {
    renderShell('/inbox');
    expect(await screen.findByRole('dialog', { name: 'Inbox' })).toHaveClass('sp-drawer');
  });

  it('phone: create is a full screen with a cross, and no dialog', () => {
    setViewport({ width: 390 });
    renderShell('/create');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'New Spark' })).toHaveTextContent('create outlet');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('phone: a Spark opens as its own screen with a back arrow, and Inbox keeps the tab bar', () => {
    setViewport({ width: 390 });
    renderShell('/sparks/a');
    expect(screen.getByRole('region', { name: 'Spark' })).toHaveTextContent('detail outlet');
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('phone: Inbox is a tab screen and keeps the tab bar', () => {
    setViewport({ width: 390 });
    renderShell('/inbox');
    expect(screen.getByRole('region', { name: 'Inbox' })).toHaveTextContent('inbox outlet');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('Map view on a phone is the map alone, with a cross that brings the list back', async () => {
    setViewport({ width: 390 });
    renderShell('/');
    await userEvent.click(await screen.findByRole('radio', { name: 'Map' }));
    expect(screen.queryByRole('region', { name: 'Sparks' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close map' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Search Sparks' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close map' }));
    expect(screen.getByRole('region', { name: 'Sparks' })).toBeInTheDocument();
  });
});
