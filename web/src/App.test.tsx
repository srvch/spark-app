import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from './App';

vi.mock('./features/map/MapCanvas', () => ({ MapCanvas: () => <div data-testid="map" /> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('AppRoutes', () => {
  it('shows the sign-in page at /login', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ code: 'unauthenticated', message: 'Sign in required' }, 401)));
    render(<MemoryRouter initialEntries={['/login']}><AppRoutes /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('shows a not-found message for unknown routes', () => {
    render(<MemoryRouter initialEntries={['/nope']}><AppRoutes /></MemoryRouter>);
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
  });
});
