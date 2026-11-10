import { divIcon, type DivIcon } from 'leaflet';
import { iconMarkup } from '../../design/Icon/icons';
import { categoryMeta } from '../../lib/categories';

export interface PinOptions {
  selected?: boolean;
  index?: number;
}

export function pinHtml(category: string, { selected = false, index = 0 }: PinOptions = {}): string {
  const meta = categoryMeta(category);
  const size = selected ? 18 : 15;
  return (
    `<div class="sp-pin${selected ? ' sp-pin--selected' : ''}" style="--cat: var(${meta.cssVar}); --i: ${index}">` +
    `<span class="sp-pin__ring">${iconMarkup(meta.icon, size, 2)}</span></div>`
  );
}

export function pinIcon(category: string, opts: PinOptions = {}): DivIcon {
  const s = opts.selected ? 44 : 34;
  return divIcon({ className: 'sp-pin-wrap', html: pinHtml(category, opts), iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
}

export const userIcon: DivIcon = divIcon({
  className: 'sp-me-wrap',
  html: '<span class="sp-me"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});
