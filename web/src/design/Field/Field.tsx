import { cloneElement, useId, type ReactElement } from 'react';
import './Field.css';

export interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** Short text shown inside the control's left edge, e.g. a country code. */
  prefix?: string;
  /** A single input, select or textarea; Field wires its id, description and invalid state. */
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}

export function Field({ label, hint, error, prefix, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  const control = cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined });
  return (
    <div className="sp-field">
      <label className="sp-field__label" htmlFor={id}>
        {label}
      </label>
      {prefix ? (
        <div className="sp-field__group">
          <span className="sp-field__prefix">{prefix}</span>
          {control}
        </div>
      ) : (
        control
      )}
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
