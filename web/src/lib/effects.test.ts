import { act } from '@testing-library/react';
import { setViewport } from '../test/matchMedia';
import { installPointerEffects, magnetOffset, spotlightVars } from './effects';

const rect = { left: 100, top: 50, width: 200, height: 100 } as DOMRect;

describe('pure helpers', () => {
  it('spotlightVars is the pointer position relative to the element', () => {
    expect(spotlightVars(rect, 130, 90)).toEqual({ mx: 30, my: 40 });
  });
  it('magnetOffset pulls toward the pointer, scaled by the element size and capped by the max', () => {
    expect(magnetOffset(rect, 200, 100)).toEqual({ dx: 0, dy: 0 }); // centre
    expect(magnetOffset(rect, 300, 150)).toEqual({ dx: 5, dy: 4 }); // corner: half the max
  });
});

describe('installPointerEffects', () => {
  let cleanup: () => void;
  let card: HTMLElement;
  let btn: HTMLElement;

  const move = (el: Element, type: string, x: number, y: number, pointerType = 'mouse') => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: pointerType });
    el.dispatchEvent(e);
  };

  beforeEach(() => {
    document.body.innerHTML = '<div class="sp-row__link" id="card"><span id="inner">x</span></div><button class="sp-btn--primary" id="btn">Go</button>';
    card = document.getElementById('card')!;
    btn = document.getElementById('btn')!;
    card.getBoundingClientRect = () => rect;
    btn.getBoundingClientRect = () => rect;
    cleanup = installPointerEffects(document);
  });
  afterEach(() => {
    cleanup();
    act(() => setViewport({ width: 1280, reducedMotion: false }));
  });

  it('lights a hovered card under the mouse and resets when the pointer leaves it', () => {
    move(document.getElementById('inner')!, 'pointermove', 130, 90);
    expect(card.style.getPropertyValue('--mx')).toBe('30px');
    expect(card.style.getPropertyValue('--my')).toBe('40px');
    expect(card.style.getPropertyValue('--sp')).toBe('1');
    move(document.body, 'pointermove', 5, 5);
    expect(card.style.getPropertyValue('--sp')).toBe('0');
  });

  it('nudges primary buttons toward the pointer and releases them on leave', () => {
    move(btn, 'pointermove', 300, 150);
    expect(btn.style.getPropertyValue('--tx')).toBe('5px');
    expect(btn.style.getPropertyValue('--ty')).toBe('4px');
    move(btn, 'pointerleave', 0, 0);
    expect(btn.style.getPropertyValue('--tx')).toBe('0px');
  });

  it('ignores touch and pen input', () => {
    move(card, 'pointermove', 130, 90, 'touch');
    move(btn, 'pointermove', 300, 150, 'pen');
    expect(card.style.getPropertyValue('--sp')).toBe('');
    expect(btn.style.getPropertyValue('--tx')).toBe('');
  });

  it('does nothing when the user prefers reduced motion', () => {
    act(() => setViewport({ width: 1280, reducedMotion: true }));
    move(card, 'pointermove', 130, 90);
    move(btn, 'pointermove', 300, 150);
    expect(card.style.getPropertyValue('--sp')).toBe('');
    expect(btn.style.getPropertyValue('--tx')).toBe('');
  });

  it('stops listening after cleanup', () => {
    cleanup();
    move(card, 'pointermove', 130, 90);
    expect(card.style.getPropertyValue('--sp')).toBe('');
  });
});
