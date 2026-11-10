/**
 * Parts of the map that other UI covers (px). On phones the controls sit on top and the list sheet below; on larger
 * screens the side panel covers the left. The map should centre on what is *visible*, not on the whole screen.
 */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** How far (px) the visible area's centre sits from the screen's centre: +dx = right of it, +dy = below it. */
export function visibleShift(i: Insets): { dx: number; dy: number } {
  return { dx: (i.left - i.right) / 2, dy: (i.top - i.bottom) / 2 };
}

/** Leaflet fitBounds padding that keeps the area clear of whatever covers the map. */
export function fitPadding(i: Insets, margin = 24): { paddingTopLeft: [number, number]; paddingBottomRight: [number, number] } {
  return {
    paddingTopLeft: [i.left + margin, i.top + margin],
    paddingBottomRight: [i.right + margin, i.bottom + margin],
  };
}

const PANEL = { desktop: 412, tablet: 352 } as const; // side-panel width plus its 12px margin (see shell.css)

export function shellInsets(o: { bp: 'phone' | 'tablet' | 'desktop'; filtersBottom: number; sheetVisible: number }): Insets {
  if (o.bp === 'phone') return { top: o.filtersBottom, right: 0, bottom: o.sheetVisible, left: 0 };
  return { top: 0, right: 0, bottom: 0, left: PANEL[o.bp] };
}

/** Ignore insets that would leave almost no map showing: Leaflet would otherwise zoom to its maximum. */
export function usableInsets(i: Insets, size: { x: number; y: number }, minVisible = 72): Insets {
  return i.top + i.bottom > size.y - minVisible || i.left + i.right > size.x - minVisible ? NO_INSETS : i;
}
