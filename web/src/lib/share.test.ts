import { afterEach, describe, expect, it, vi } from 'vitest';
import { canNativeShare, copyText, shareMessage, sparkShareUrl, whatsappHref } from './share';

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as any).share;
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

describe('share links', () => {
  it('builds the /s/<id> link the server renders previews for', () => {
    expect(sparkShareUrl('abc', 'https://spark.example')).toBe('https://spark.example/s/abc');
    expect(sparkShareUrl('abc')).toBe(`${window.location.origin}/s/abc`);
  });

  it('writes a short invitation that names the Spark', () => {
    expect(shareMessage('Board games')).toBe('Join me at "Board games" on Spark');
  });

  it('builds a WhatsApp link with the message and the link, safely encoded', () => {
    const href = whatsappHref('Join me at "Tea & chat" on Spark', 'https://spark.example/s/abc');
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(href.split('?text=')[1])).toBe('Join me at "Tea & chat" on Spark https://spark.example/s/abc');
  });
});

describe('copyText', () => {
  it('uses the clipboard when there is one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect(await copyText('hello')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('falls back to selecting text when the clipboard API is unavailable', async () => {
    const exec = vi.fn().mockReturnValue(true);
    (document as any).execCommand = exec;
    expect(await copyText('hello')).toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(document.querySelectorAll('textarea')).toHaveLength(0); // cleaned up
  });

  it('says so when copying is not possible', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    (document as any).execCommand = vi.fn().mockReturnValue(false);
    expect(await copyText('hello')).toBe(false);
  });
});

describe('canNativeShare', () => {
  it('is true only where the browser has a share sheet', () => {
    expect(canNativeShare()).toBe(false);
    (navigator as any).share = vi.fn();
    expect(canNativeShare()).toBe(true);
  });
});
