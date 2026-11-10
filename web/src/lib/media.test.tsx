import { act, renderHook } from '@testing-library/react';
import { setViewport } from '../test/matchMedia';
import { useBreakpoint, useColorScheme, usePrefersReducedMotion } from './media';

afterEach(() => {
  act(() => setViewport({ width: 1280, scheme: 'light', reducedMotion: false }));
});

describe('media hooks', () => {
  it.each([
    [390, 'phone'],
    [719, 'phone'],
    [720, 'tablet'],
    [1099, 'tablet'],
    [1100, 'desktop'],
    [1440, 'desktop'],
  ])('width %i → %s', (width, expected) => {
    setViewport({ width });
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe(expected);
  });

  it('reacts to viewport changes', () => {
    setViewport({ width: 1280 });
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe('desktop');
    act(() => setViewport({ width: 500 }));
    expect(result.current).toBe('phone');
  });

  it('tracks colour scheme and reduced motion', () => {
    const scheme = renderHook(() => useColorScheme());
    const reduce = renderHook(() => usePrefersReducedMotion());
    expect(scheme.result.current).toBe('light');
    expect(reduce.result.current).toBe(false);
    act(() => setViewport({ scheme: 'dark', reducedMotion: true }));
    expect(scheme.result.current).toBe('dark');
    expect(reduce.result.current).toBe(true);
  });
});
