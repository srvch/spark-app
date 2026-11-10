import { cloneElement, useId, type ReactElement } from 'react';
import './Field.css';

export interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** A single input, select or textarea; Field wires its id, description and invalid state. */
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="sp-field">
      <label className="sp-field__label" htmlFor={id}>
        {label}
      </label>
      {cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && !error && (
        <span className="sp-field__hint" id={hintId}>
          {hint}
        </span>
      )}
      {error && (
        <span className="sp-field__error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
