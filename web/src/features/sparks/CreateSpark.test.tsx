import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { CreateSpark } from './CreateSpark';

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/create']}>
      <Routes>
        <Route path="/create" element={<CreateSpark />} />
        <Route path="/sparks/:id" element={<><p>detail page</p><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CreateSpark', () => {
  it('submits the form and navigates to the new Spark', async () => {
    const fetchFn = vi.fn().mockImplementation(async (url: string) =>
      String(url).includes('/geocode/search')
        ? new Response(JSON.stringify([{ name: 'Koramangala', label: 'Koramangala, Bengaluru, India', lat: 12.9352, lng: 77.6245 }]), { status: 200, headers: { 'content-type': 'application/json' } })
        : new Response(JSON.stringify({ id: 'new-id' }), { status: 201, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchFn);
    renderPage();

    await userEvent.type(screen.getByLabelText(/title/i), 'Morning yoga');
    await userEvent.click(screen.getByRole('button', { name: 'Fitness' }));
    await userEvent.click(screen.getByRole('button', { name: 'Change area' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search for a place' }), 'koramangala{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: /Koramangala, Bengaluru/ }));
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Sony World Signal park');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));

    await screen.findByText('detail page');
    expect(screen.getByTestId('where')).toHaveTextContent('/sparks/new-id?share=1'); // lands on the Spark with the share dialog open
    const body = JSON.parse(fetchFn.mock.calls.find(([u]) => String(u).endsWith('/api/sparks'))![1].body);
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

  it('sends the chosen join mode and duration from the segmented controls', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'new-id' }), { status: 201, headers: { 'content-type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchFn);
    renderPage();
    await userEvent.type(screen.getByLabelText(/title/i), 'Chess');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Cafe');
    await userEvent.click(screen.getByRole('radio', { name: 'I approve' }));
    await userEvent.click(screen.getByRole('radio', { name: '90 min' }));
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));
    await screen.findByText('detail page');
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toMatchObject({ joinMode: 'approval', durationMin: 90 });
  });

  it('marks the selected category and starts with Study', async () => {
    renderPage();
    expect(screen.getByRole('button', { name: 'Study' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Gaming' }));
    expect(screen.getByRole('button', { name: 'Gaming' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Study' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('disables the submit button while creating', async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => { resolve = r; })));
    renderPage();
    await userEvent.type(screen.getByLabelText(/title/i), 'Slow one');
    await userEvent.type(screen.getByLabelText(/exact venue/i), 'Somewhere');
    await userEvent.click(screen.getByRole('button', { name: /create spark/i }));
    expect(screen.getByRole('button', { name: /create spark/i })).toBeDisabled();
    resolve(new Response(JSON.stringify({ id: 'x' }), { status: 201, headers: { 'content-type': 'application/json' } }));
    await screen.findByText('detail page');
  });
});
