import type { CSSProperties, ReactNode } from 'react';
import { categoryMeta } from '../../lib/categories';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import './Chip.css';

export interface ChipProps {
  children: ReactNode;
  icon?: IconName;
  category?: string;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Chip({ children, icon, category, selected, onClick, className }: ChipProps) {
  const style = category ? ({ '--cat': `var(${categoryMeta(category).cssVar})` } as CSSProperties) : undefined;
  const cls = ['sp-chip', selected && 'sp-chip--on', category && 'sp-chip--cat', className].filter(Boolean).join(' ');
  const content = (
    <>
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} style={style} aria-pressed={!!selected} onClick={onClick}>
      {content}
    </button>
  ) : (
    <span className={cls} style={style}>
      {content}
    </span>
  );
}
