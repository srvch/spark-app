import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING_PANEL } from '../../lib/motion';

/** `map` hides the panel so the map is full; `list` makes it the full width. */
export type PanelMode = 'split' | 'map' | 'list';

export function SidePanel({ label, children, mode = 'split' }: { label: string; children: ReactNode; mode?: PanelMode }) {
  return (
    <m.aside
      className={`sp-panel${mode === 'list' ? ' sp-panel--wide' : ''}${mode === 'map' ? ' sp-panel--hidden' : ''}`}
      aria-label={label}
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_PANEL}
    >
      <div className="sp-panel__scroll">{children}</div>
    </m.aside>
  );
}
