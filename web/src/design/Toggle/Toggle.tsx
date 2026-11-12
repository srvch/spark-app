import { useId } from 'react';
import './Toggle.css';

export interface ToggleProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** An on/off switch (role="switch"): a real button, so it works with the keyboard and screen readers. */
export function Toggle({ label, hint, checked, onChange, disabled = false }: ToggleProps) {
  const id = useId();
  return (
    <div className="sp-toggle">
      <span className="sp-toggle__text">
        <span id={`${id}-label`} className="sp-toggle__label">
          {label}
        </span>
        {hint && <small className="sp-toggle__hint">{hint}</small>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        disabled={disabled}
        className="sp-toggle__switch"
        onClick={() => onChange(!checked)}
      >
        <span className="sp-toggle__knob" />
      </button>
    </div>
  );
}
