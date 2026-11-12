import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useInstallPrompt } from './useInstallPrompt';

const ua = (value: string) => Object.defineProperty(navigator, 'userAgent', { value, configurable: true });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36';

function standalone(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && /display-mode:\s*standalone/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as any;
}

afterEach(() => {
  ua(DESKTOP);
  delete (navigator as any).standalone;
});

describe('useInstallPrompt', () => {
  it('is "none" in an ordinary desktop browser with no install offer', () => {
    ua(DESKTOP);
    standalone(false);
    expect(renderHook(() => useInstallPrompt()).result.current.mode).toBe('none');
  });

  it('is "installed" when already running from the home screen', () => {
    standalone(true);
    expect(renderHook(() => useInstallPrompt()).result.current.mode).toBe('installed');
  });

  it('is "ios" for iPhone Safari that has not been added to the home screen', () => {
    ua(IPHONE);
    standalone(false);
    expect(renderHook(() => useInstallPrompt()).result.current.mode).toBe('ios');
  });

  it('is "installed" for an iPhone running as a home-screen app', () => {
    ua(IPHONE);
    standalone(false);
    (navigator as any).standalone = true;
    expect(renderHook(() => useInstallPrompt()).result.current.mode).toBe('installed');
  });

  it('becomes "prompt" when the browser offers an install, and installing asks the browser', async () => {
    ua(DESKTOP);
    standalone(false);
    const { result } = renderHook(() => useInstallPrompt());
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) });
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true); // we show our own button instead of the browser's mini bar
    expect(result.current.mode).toBe('prompt');
    await act(async () => result.current.install());
    expect(prompt).toHaveBeenCalled();
    expect(result.current.mode).toBe('installed'); // accepted
  });

  it('goes back to "installed" when the app gets installed', () => {
    ua(DESKTOP);
    standalone(false);
    const { result } = renderHook(() => useInstallPrompt());
    act(() => void window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(), userChoice: new Promise(() => {}) })));
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(result.current.mode).toBe('installed');
  });
});
