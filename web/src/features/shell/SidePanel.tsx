import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING_PANEL } from '../../lib/motion';
import { Icon } from '../../design';

/** `map` hides the panel so the map is full; `list` makes it the full width, with a cross back to Split. */
export type PanelMode = 'split' | 'map' | 'list';

export function SidePanel({
  label,
  children,
  mode = 'split',
  onClose,
}: {
  label: string;
  children: ReactNode;
  mode?: PanelMode;
  onClose?: () => void;
}) {
  return (
    <m.aside
      className={`sp-panel${mode === 'list' ? ' sp-panel--wide' : ''}${mode === 'map' ? ' sp-panel--hidden' : ''}`}
      aria-label={label}
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_PANEL}
    >
      <div className="sp-panel__scroll">
        {mode === 'list' && onClose && (
          <button type="button" className="sp-listclose" aria-label="Close list view" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        )}
        {children}
      </div>
    </m.aside>
  );
}
