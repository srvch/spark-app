type Opts = { width?: number; scheme?: 'light' | 'dark'; reducedMotion?: boolean };

const state: Required<Opts> = { width: 1280, scheme: 'light', reducedMotion: false };
const listeners = new Set<{ mql: MediaQueryList; cb: () => void }>();

function evaluate(query: string): boolean {
  const min = query.match(/\(min-width:\s*(\d+)px\)/);
  if (min) return state.width >= Number(min[1]);
  if (/prefers-color-scheme:\s*dark/.test(query)) return state.scheme === 'dark';
  if (/prefers-color-scheme:\s*light/.test(query)) return state.scheme === 'light';
  if (/prefers-reduced-motion:\s*reduce/.test(query)) return state.reducedMotion;
  return false;
}

function install(): void {
  window.matchMedia = ((query: string) => {
    const mql = {
      media: query,
      get matches() {
        return evaluate(query);
      },
      onchange: null,
      addEventListener: (_: string, cb: () => void) => listeners.add({ mql: mql as unknown as MediaQueryList, cb }),
      removeEventListener: (_: string, cb: () => void) => {
        for (const l of listeners) if (l.cb === cb) listeners.delete(l);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
    return mql as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

export function setViewport(opts: Opts = {}): void {
  Object.assign(state, opts);
  if (opts.width !== undefined) Object.defineProperty(window, 'innerWidth', { value: opts.width, configurable: true });
  install();
  for (const l of [...listeners]) l.cb();
}
