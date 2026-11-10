export interface TileConfig {
  url: string;
  attribution: string;
}

type Env = {
  VITE_MAP_TILES_LIGHT?: string;
  VITE_MAP_TILES_DARK?: string;
  VITE_MAP_ATTRIBUTION?: string;
  DEV?: boolean;
};

const DEFAULT_ATTRIBUTION = '© OpenStreetMap contributors © CARTO';

export function resolveTiles(scheme: 'light' | 'dark', env: Env = import.meta.env): TileConfig | null {
  const url = (scheme === 'dark' ? env.VITE_MAP_TILES_DARK : env.VITE_MAP_TILES_LIGHT) || env.VITE_MAP_TILES_LIGHT;
  if (url) return { url, attribution: env.VITE_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION };
  if (env.DEV) return { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors' };
  return null;
}
