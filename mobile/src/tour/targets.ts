// Screens register the views the tour can point at. Measured on demand, so layout is always current.
type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };
const targets = new Map<string, Measurable>();

export function setTarget(key: string, view: unknown): void {
  if (view && typeof (view as Measurable).measureInWindow === 'function') targets.set(key, view as Measurable);
  else targets.delete(key);
}

export type Rect = { x: number; y: number; w: number; h: number };

export function measureTarget(key: string): Promise<Rect | null> {
  const view = targets.get(key);
  if (!view) return Promise.resolve(null);
  return new Promise((resolve) => {
    view.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, w, h } : null));
  });
}
