import { render, screen } from '@testing-library/react';
import { Field } from './Field';

describe('Field', () => {
  it('labels its control and keeps the control usable by label text', () => {
    render(<Field label="Title"><input className="sp-input" /></Field>);
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
  });

  it('links a hint to the control via aria-describedby without polluting the label', () => {
    render(<Field label="Exact venue" hint="Shown only to people who join"><input className="sp-input" /></Field>);
    const input = screen.getByLabelText('Exact venue');
    expect(input).toHaveAccessibleDescription('Shown only to people who join');
  });

  it('shows an error message and marks the control invalid', () => {
    render(<Field label="Title" error="Title is required"><input className="sp-input" /></Field>);
    const input = screen.getByLabelText('Title');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required');
    expect(input).toHaveAccessibleDescription('Title is required');
  });

  it('works with select and textarea controls', () => {
    render(
      <>
        <Field label="Area"><select className="sp-input"><option>Indiranagar</option></select></Field>
        <Field label="Description (optional)"><textarea className="sp-input" /></Field>
      </>,
    );
    expect(screen.getByLabelText('Area').tagName).toBe('SELECT');
    expect(screen.getByLabelText(/description/i).tagName).toBe('TEXTAREA');
  });

  it('renders a visible prefix next to the control', () => {
    render(<Field label="Mobile number" prefix="+91"><input className="sp-input" /></Field>);
    expect(screen.getByText('+91')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile number').tagName).toBe('INPUT');
  });
});
