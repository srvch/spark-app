import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING_PANEL } from '../../lib/motion';

export function SidePanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <m.aside
      className="sp-panel"
      aria-label={label}
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_PANEL}
    >
      <div className="sp-panel__scroll">{children}</div>
    </m.aside>
  );
}
