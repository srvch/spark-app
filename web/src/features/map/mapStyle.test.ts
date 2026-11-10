import { resolveTiles } from './mapStyle';

describe('resolveTiles', () => {
  it('uses the configured light and dark URLs', () => {
    const env = { VITE_MAP_TILES_LIGHT: 'https://t/light/{z}/{x}/{y}.png', VITE_MAP_TILES_DARK: 'https://t/dark/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('light', env)?.url).toBe('https://t/light/{z}/{x}/{y}.png');
    expect(resolveTiles('dark', env)?.url).toBe('https://t/dark/{z}/{x}/{y}.png');
  });

  it('defaults the attribution and honours an override', () => {
    const base = { VITE_MAP_TILES_LIGHT: 'https://t/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('light', base)?.attribution).toBe('© OpenStreetMap contributors © CARTO');
    expect(resolveTiles('light', { ...base, VITE_MAP_ATTRIBUTION: '© Me' })?.attribution).toBe('© Me');
  });

  it('falls back to OpenStreetMap only in development', () => {
    expect(resolveTiles('light', { DEV: true })?.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(resolveTiles('dark', { DEV: true })?.attribution).toBe('© OpenStreetMap contributors');
  });

  it('returns null in production when nothing is configured', () => {
    expect(resolveTiles('light', { DEV: false })).toBeNull();
  });

  it('falls back to the light URL when only light is configured', () => {
    const env = { VITE_MAP_TILES_LIGHT: 'https://t/light/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('dark', env)?.url).toBe('https://t/light/{z}/{x}/{y}.png');
  });
});
