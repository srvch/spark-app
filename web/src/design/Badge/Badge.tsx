import type { ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import './Badge.css';

export type BadgeTone = 'soon' | 'ok' | 'info' | 'muted' | 'danger';

export function Badge({ tone = 'muted', icon, children }: { tone?: BadgeTone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`sp-badge sp-badge--${tone}`}>
      {icon && <Icon name={icon} size={12} strokeWidth={2.2} />}
      {children}
    </span>
  );
}
