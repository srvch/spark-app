export const SPRING_SHEET = { type: 'spring', stiffness: 380, damping: 36, mass: 1 } as const;
export const SPRING_PANEL = { type: 'spring', stiffness: 420, damping: 38 } as const;
export const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;
export const DURATION = { fast: 0.12, base: 0.2, slow: 0.32 } as const;

/** Seconds of delay for the nth row in a staggered list (45 ms steps, capped at 8 rows). */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), 7) * 0.045;
}
