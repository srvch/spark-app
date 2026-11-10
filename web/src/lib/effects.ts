/**
 * Pointer-driven polish ported from the portfolio: a mint spotlight that follows the mouse inside cards,
 * and primary buttons that lean toward the cursor. Mouse only; skipped for touch/pen and reduced motion.
 * The effects themselves are drawn by CSS (srvch.css) from the custom properties set here.
 */
const SPOT = '.sp-row__link, .sp-inbox__item, .sp-admin__card, .sp-detail__facts, .sp-preview, .sp-person, .sp-venue';
const MAGNET = '.sp-btn--primary';
const MAGNET_MAX_X = 10;
const MAGNET_MAX_Y = 8;

export function spotlightVars(r: Pick<DOMRect, 'left' | 'top'>, x: number, y: number): { mx: number; my: number } {
  return { mx: x - r.left, my: y - r.top };
}

export function magnetOffset(r: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, x: number, y: number): { dx: number; dy: number } {
  const dx = ((x - (r.left + r.width / 2)) / r.width) * MAGNET_MAX_X;
  const dy = ((y - (r.top + r.height / 2)) / r.height) * MAGNET_MAX_Y;
  return { dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10 };
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function installPointerEffects(root: Document = document): () => void {
  let lastSpot: HTMLElement | null = null;
  let lastMagnet: HTMLElement | null = null;

  const releaseSpot = () => {
    lastSpot?.style.setProperty('--sp', '0');
    lastSpot = null;
  };
  const releaseMagnet = () => {
    if (!lastMagnet) return;
    lastMagnet.style.setProperty('--tx', '0px');
    lastMagnet.style.setProperty('--ty', '0px');
    lastMagnet = null;
  };

  const onMove = (e: Event) => {
    const pe = e as PointerEvent;
    if (pe.pointerType !== 'mouse' || calm()) return;
    const target = pe.target as Element | null;

    const spot = (target?.closest?.(SPOT) as HTMLElement | null) ?? null;
    if (lastSpot && lastSpot !== spot) releaseSpot();
    if (spot) {
      const { mx, my } = spotlightVars(spot.getBoundingClientRect(), pe.clientX, pe.clientY);
      spot.style.setProperty('--mx', `${mx}px`);
      spot.style.setProperty('--my', `${my}px`);
      spot.style.setProperty('--sp', '1');
      lastSpot = spot;
    }

    const magnet = (target?.closest?.(MAGNET) as HTMLElement | null) ?? null;
    if (lastMagnet && lastMagnet !== magnet) releaseMagnet();
    if (magnet) {
      const { dx, dy } = magnetOffset(magnet.getBoundingClientRect(), pe.clientX, pe.clientY);
      magnet.style.setProperty('--tx', `${dx}px`);
      magnet.style.setProperty('--ty', `${dy}px`);
      lastMagnet = magnet;
    }
  };
  const onLeave = (e: Event) => {
    if ((e.target as Element | null)?.closest?.(MAGNET)) releaseMagnet();
  };

  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerleave', releaseSpot);
  root.addEventListener('pointerout', onLeave);
  // pointerleave does not bubble; listen in the capture phase so a button's own leave still reaches us.
  root.addEventListener('pointerleave', onLeave, true);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', releaseSpot);
    root.removeEventListener('pointerout', onLeave);
    root.removeEventListener('pointerleave', onLeave, true);
    releaseSpot();
    releaseMagnet();
  };
}
