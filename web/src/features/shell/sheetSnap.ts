export type Snap = 'peek' | 'half' | 'full';
export const SNAP_ORDER: Snap[] = ['peek', 'half', 'full'];

export interface SnapHeights {
  peek: number;
  half: number;
  full: number;
}

export function snapHeights(viewportHeight: number): SnapHeights {
  return { peek: 184, half: Math.round(viewportHeight * 0.52), full: Math.round(viewportHeight * 0.92) };
}

/**
 * Chooses the snap point for a sheet released at `visible` px of height.
 * `velocityY` is the pointer velocity in px/s: positive = moving down (sheet shrinking).
 */
export function nearestSnap(visible: number, velocityY: number, heights: SnapHeights): Snap {
  const projected = visible - velocityY * 0.18;
  let best: Snap = 'peek';
  let bestDistance = Infinity;
  for (const s of SNAP_ORDER) {
    const d = Math.abs(heights[s] - projected);
    if (d < bestDistance) {
      best = s;
      bestDistance = d;
    }
  }
  return best;
}
