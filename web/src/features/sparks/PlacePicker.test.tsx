import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { PlacePicker } from './PlacePicker';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const here = { name: 'Indiranagar', lat: 12.97, lng: 77.64 };

afterEach(() => vi.unstubAllGlobals());

describe('PlacePicker', () => {
  it('searches as you type, after a pause, from three characters', async () => {
    const fetchFn = vi.fn((url: string) =>
      Promise.resolve(url.includes('/geocode/search') ? json([{ name: 'Koramangala', lat: 12.93, lng: 77.62 }]) : json({})),
    );
    vi.stubGlobal('fetch', fetchFn);
    render(<PlacePicker value={here} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Change area' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search for a place' }), 'kor');
    expect(await screen.findByText('Koramangala')).toBeInTheDocument();
    expect(fetchFn.mock.calls.some(([u]) => String(u).includes('q=kor'))).toBe(true);
  });

  it('pick on map returns the name under the pin and its coordinates', async () => {
    const fetchFn = vi.fn((url: string) =>
      Promise.resolve(url.includes('/geocode/reverse') ? json({ name: 'Jayanagar', lat: 12.92, lng: 77.58 }) : json({})),
    );
    vi.stubGlobal('fetch', fetchFn);
    const onChange = vi.fn();
    render(<PlacePicker value={here} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pick on map' }));
    await waitFor(() => expect(screen.getByText('Jayanagar')).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Use this spot' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jayanagar' }));
    expect(onChange.mock.calls[0][0]).toMatchObject({ lat: expect.any(Number), lng: expect.any(Number) });
  });
});
