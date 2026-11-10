import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { CreateSpark } from './CreateSpark';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/create']}>
      <Routes>
        <Route path="/create" element={<CreateSpark />} />
        <Route path="/sparks/:id" element={<p>detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CreateSpark', () => {
  it('submits the form and navigates to the new Spark', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'new-id' }), { status: 201, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchFn);
    renderPage();

    await userEvent.type(screen.getByLabelText(/title/i), 'Morning yoga');
    await userEvent.selectOptions(screen.getByLabelText(/category/i), 'fitness');
    await userEvent.selectOptions(screen.getByLabelText(/area/i), 'Koramangala');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Sony World Signal park');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));

    await screen.findByText('detail page');
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body).toMatchObject({
      title: 'Morning yoga', category: 'fitness', areaLabel: 'Koramangala',
      venueText: 'Sony World Signal park', durationMin: 60, capacity: 6, joinMode: 'instant',
      lat: 12.9352, lng: 77.6245,
    });
    expect(new Date(body.startsAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('shows the server error and stays on the form', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 'host_limit', message: 'You can host up to 5 active Sparks' }), {
        status: 429, headers: { 'content-type': 'application/json' },
      }),
    ));
    renderPage();
    await userEvent.type(screen.getByLabelText(/title/i), 'Another one');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Somewhere');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));
    expect(await screen.findByText(/up to 5 active Sparks/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('detail page')).not.toBeInTheDocument());
  });
});
