import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../Icon/Icon';
import './PillSelect.css';

export interface PillOption<T extends string | number> {
  value: T;
  label: string;
}

export interface PillSelectProps<T extends string | number> {
  label: string;
  value: T;
  options: PillOption<T>[];
  onChange: (value: T) => void;
}

/**
 * A compact outlined pill (small label over the current value) that opens a styled listbox.
 * Follows the ARIA select-only combobox pattern: arrows/Home/End move, Enter/Space choose, Escape closes.
 */
export function PillSelect<T extends string | number>({ label, value, options, onChange }: PillSelectProps<T>) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(selected);
  const current = options[selected];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  function show() {
    setActive(selected);
    setOpen(true);
  }
  function choose(i: number) {
    onChange(options[i].value);
    setOpen(false);
    button.current?.focus();
  }
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault();
        if (!open) return show();
        setActive((a) => Math.min(last, Math.max(0, a + (e.key === 'ArrowDown' ? 1 : -1))));
        return;
      }
      case 'Home':
      case 'End':
        if (open) {
          e.preventDefault();
          setActive(e.key === 'Home' ? 0 : last);
        }
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (open) choose(active);
        else show();
        return;
      case 'Escape':
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        return;
      case 'Tab':
        setOpen(false);
    }
  }

  const listId = `${id}-list`;
  return (
    <div className="sp-pillselect" ref={root}>
      <button
        ref={button}
        type="button"
        role="combobox"
        className="sp-pillselect__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span id={`${id}-label`} className="sp-pillselect__label">
          {label}
        </span>
        <span id={`${id}-value`} className="sp-pillselect__value">
          {current?.label}
        </span>
        <Icon name="chevron-down" size={16} />
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="sp-pillselect__list">
          {options.map((o, i) => (
            <li
              key={String(o.value)}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === selected}
              className={`sp-pillselect__opt${i === active ? ' is-active' : ''}`}
              onPointerEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span>{o.label}</span>
              {i === selected && <Icon name="check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
