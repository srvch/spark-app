import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from './media';

const DURATION_MS = 600;

/** Eases the shown number toward `target` (from wherever it currently is). Static for reduced motion. */
export function useCountUp(target: number): number {
  const reduce = usePrefersReducedMotion();
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (reduce) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    if (start === target) return;
    let t0: number | null = null;
    let raf = 0;
    const frame = (ts: number) => {
      if (t0 === null) t0 = ts;
      const t = Math.min((ts - t0) / DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(start + (target - start) * eased);
      from.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce]);

  return shown;
}
