import { useRef, type KeyboardEvent } from 'react';
import './Segmented.css';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: string;
  /** A small count shown next to the label, e.g. unread messages. Hidden when 0. */
  badge?: number;
  /** A short description under the label. Decorative: not read as part of the option's name. */
  hint?: string;
}

export interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = options.findIndex((o) => o.value === value);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + options.length) % options.length;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div className="sp-seg" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, idx) => {
        const checked = o.value === value;
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={`sp-seg__opt${checked ? ' sp-seg__opt--on' : ''}`}
            onClick={() => onChange(o.value)}
          >
            <span className="sp-seg__label">{o.label}</span>
            {o.hint ? <span className="sp-seg__hint" aria-hidden="true">{o.hint}</span> : null}
            {o.badge ? ' ' : null}
            {o.badge ? <span className="sp-seg__badge">{o.badge > 99 ? '99+' : o.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
