import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setViewport } from '../test/matchMedia';
import { ThemeToggle } from '../design/ThemeToggle/ThemeToggle';
import { useColorScheme } from './media';
import { setTheme, storedTheme } from './theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});
afterEach(() => act(() => setViewport({ width: 1280, scheme: 'light' })));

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
});
