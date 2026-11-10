import { act, renderHook } from '@testing-library/react';
import { setViewport } from '../test/matchMedia';
import { useCountUp } from './useCountUp';

let now = 0;
let queue: Array<(t: number) => void> = [];
beforeEach(() => {
  now = 0;
  queue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => (queue.push(cb), queue.length));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => setViewport({ width: 1280, reducedMotion: false }));
});
const tick = (ms: number) => act(() => {
  now += ms;
  const cbs = queue;
  queue = [];
  cbs.forEach((cb) => cb(now));
});

describe('useCountUp', () => {
  it('starts at the target (no flash of 0) and eases to a new one', () => {
    const { result, rerender } = renderHook(({ n }) => useCountUp(n), { initialProps: { n: 4 } });
    expect(result.current).toBe(4);
    rerender({ n: 10 });
    tick(0);
    tick(250);
    expect(result.current).toBeGreaterThan(4);
    expect(result.current).toBeLessThan(10);
    tick(1000);
    expect(result.current).toBe(10);
  });

  it('jumps straight to the target for reduced motion', () => {
    act(() => setViewport({ width: 1280, reducedMotion: true }));
    const { result, rerender } = renderHook(({ n }) => useCountUp(n), { initialProps: { n: 1 } });
    rerender({ n: 9 });
    expect(result.current).toBe(9);
  });
});
