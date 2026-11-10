import type { CSSProperties } from 'react';
import './CapacityBar.css';

export interface CapacityBarProps {
  joined: number;
  capacity: number;
  compact?: boolean;
  showLabel?: boolean;
}

export function CapacityBar({ joined, capacity, compact = false, showLabel = true }: CapacityBarProps) {
  const total = Math.max(1, Math.min(capacity, 20));
  const filled = Math.max(0, Math.min(joined, total));
  const full = filled >= total;
  const label = `${filled} of ${capacity} joined`;
  return (
    <div className={['sp-cap', compact && 'sp-cap--compact', full && 'sp-cap--full'].filter(Boolean).join(' ')}>
      <div className="sp-cap__segs" role="img" aria-label={label}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < filled ? 'is-filled' : undefined} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      {showLabel && <span className="sp-cap__label">{label}</span>}
    </div>
  );
}
