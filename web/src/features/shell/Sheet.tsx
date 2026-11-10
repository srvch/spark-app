import { useEffect, type ReactNode } from 'react';
import { animate, m, useDragControls, useMotionValue, type PanInfo } from 'motion/react';
import { SPRING_SHEET } from '../../lib/motion';
import { useViewportHeight } from '../../lib/useViewportHeight';
import { nearestSnap, SNAP_ORDER, snapHeights, type Snap } from './sheetSnap';

export interface SheetProps {
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  label: string;
  header?: ReactNode;
  children: ReactNode;
}

export function Sheet({ snap, onSnapChange, label, header, children }: SheetProps) {
  const viewport = useViewportHeight();
  const heights = snapHeights(viewport);
  const offsetFor = (s: Snap) => heights.full - heights[s];
  const y = useMotionValue(offsetFor(snap));
  const controls = useDragControls();

  useEffect(() => {
    const controlsAnim = animate(y, offsetFor(snap), SPRING_SHEET);
    return () => controlsAnim.stop();
  }, [snap, heights.peek, heights.half, heights.full]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const visible = heights.full - y.get();
    const target = nearestSnap(visible, info.velocity.y, heights);
    if (target === snap) animate(y, offsetFor(target), SPRING_SHEET);
    else onSnapChange(target);
  };

  const cycle = () => onSnapChange(SNAP_ORDER[(SNAP_ORDER.indexOf(snap) + 1) % SNAP_ORDER.length]);

  return (
    <m.section
      className="sp-sheet"
      data-snap={snap}
      aria-label={label}
      style={{ y, height: heights.full, ['--sheet-hidden' as string]: `${offsetFor(snap)}px` }}
      drag="y"
      dragControls={controls}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: offsetFor('peek') }}
      dragElastic={0.06}
      dragMomentum={false}
      onDragEnd={onDragEnd}
    >
      <div className="sp-sheet__grab" onPointerDown={(e) => controls.start(e)}>
        <button
          type="button"
          className="sp-sheet__handle"
          aria-label={snap === 'full' ? 'Collapse list' : 'Expand list'}
          aria-expanded={snap !== 'peek'}
          onClick={cycle}
        >
          <span />
        </button>
        {header}
      </div>
      <div className="sp-sheet__body">{children}</div>
    </m.section>
  );
}
