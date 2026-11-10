import { divIcon, type DivIcon } from 'leaflet';
import { iconMarkup } from '../../design/Icon/icons';
import { categoryMeta } from '../../lib/categories';

export interface PinOptions {
  selected?: boolean;
  hovered?: boolean;
  index?: number;
}

export function pinHtml(category: string, { selected = false, hovered = false, index = 0 }: PinOptions = {}): string {
  const meta = categoryMeta(category);
  const size = selected ? 20 : 17;
  return (
    `<div class="sp-pin${selected ? ' sp-pin--selected' : ''}${hovered ? ' sp-pin--hover' : ''}" style="--cat: var(${meta.cssVar}); --i: ${index}">` +
    `<span class="sp-pin__ring">${iconMarkup(meta.icon, size, 2)}</span></div>`
  );
}

export function pinIcon(category: string, opts: PinOptions = {}): DivIcon {
  const s = opts.selected ? 48 : 40;
  return divIcon({ className: 'sp-pin-wrap', html: pinHtml(category, opts), iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
}

export const userIcon: DivIcon = divIcon({
  className: 'sp-me-wrap',
  html: '<span class="sp-me"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

export function clusterIcon(count: number): DivIcon {
  const s = count > 9 ? 50 : 44;
  return divIcon({
    className: 'sp-pin-wrap',
    html: `<div class="sp-pin sp-pin--cluster"><span class="sp-pin__ring"><b>${count}</b></span></div>`,
    iconSize: [s, s],
    iconAnchor: [s / 2, s / 2],
  });
}

const cache = new Map<string, DivIcon>();
/** Stable icon instances: react-leaflet calls setIcon whenever the icon identity changes, which would replay the drop animation. */
export function cachedPinIcon(category: string, opts: PinOptions = {}): DivIcon {
  const key = `${category}|${!!opts.selected}|${!!opts.hovered}|${opts.index ?? 0}`;
  let icon = cache.get(key);
  if (!icon) {
    icon = pinIcon(category, opts);
    cache.set(key, icon);
  }
  return icon;
}
export function cachedClusterIcon(count: number): DivIcon {
  const key = `cluster|${count}`;
  let icon = cache.get(key);
  if (!icon) {
    icon = clusterIcon(count);
    cache.set(key, icon);
  }
  return icon;
}
