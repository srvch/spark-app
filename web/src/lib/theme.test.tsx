import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setViewport } from '../test/matchMedia';
import { ThemeToggle } from '../design/ThemeToggle/ThemeToggle';
import { useColorScheme } from './media';
import { setTheme, setThemeWithWipe, storedTheme } from './theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});
afterEach(() => act(() => setViewport({ width: 1280, scheme: 'light', reducedMotion: false })));

describe('theme', () => {
  it('stores the choice and sets data-theme on <html>', () => {
    expect(storedTheme()).toBeNull();
    setTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(storedTheme()).toBe('dark');
  });

  it('ignores junk in storage', () => {
    localStorage.setItem('spark-theme', 'purple');
    expect(storedTheme()).toBeNull();
  });

  it('useColorScheme follows the OS until a theme is chosen, then the choice wins', () => {
    act(() => setViewport({ width: 1280, scheme: 'dark' }));
    const { result } = renderHook(() => useColorScheme());
    expect(result.current).toBe('dark');
    act(() => setTheme('light'));
    expect(result.current).toBe('light');
  });

  it('ThemeToggle flips between light and dark and labels the action', async () => {
    act(() => setViewport({ width: 1280, scheme: 'light' }));
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  describe('setThemeWithWipe', () => {
    const origin = { left: 10, top: 20, width: 40, height: 40 } as DOMRect;
    afterEach(() => {
      delete (document as any).startViewTransition;
      delete (document.documentElement as any).animate;
    });

    it('applies the theme immediately when View Transitions are unsupported', () => {
      setThemeWithWipe('dark', origin);
      expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('runs the change inside a view transition and animates a circular reveal from the button', async () => {
      const animate = vi.fn();
      (document.documentElement as any).animate = animate;
      (document as any).startViewTransition = (cb: () => void) => {
        cb();
        return { ready: Promise.resolve() };
      };
      setThemeWithWipe('dark', origin);
      expect(document.documentElement.dataset.theme).toBe('dark');
      await Promise.resolve();
      await Promise.resolve();
      const [frames, opts] = animate.mock.calls[0];
      expect(frames.clipPath[0]).toBe('circle(0px at 30px 40px)');
      expect(opts.pseudoElement).toBe('::view-transition-new(root)');
    });

    it('skips the animation for reduced motion', () => {
      act(() => setViewport({ width: 1280, reducedMotion: true }));
      const start = vi.fn();
      (document as any).startViewTransition = start;
      setThemeWithWipe('light', origin);
      expect(start).not.toHaveBeenCalled();
      expect(document.documentElement.dataset.theme).toBe('light');
    });
  });
});
