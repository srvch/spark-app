import { nearestSnap, snapHeights } from './sheetSnap';

const h = snapHeights(800);

describe('snapHeights', () => {
  it('returns peek 184 (clear of the tab bar and the view toggle), half 52% and full 92% of the viewport', () => {
    expect(h).toEqual({ peek: 184, half: 416, full: 736 });
  });
});

describe('nearestSnap', () => {
  it('snaps to the nearest height when released without velocity', () => {
    expect(nearestSnap(416, 0, h)).toBe('half');
    expect(nearestSnap(330, 0, h)).toBe("half");
    expect(nearestSnap(200, 0, h)).toBe('peek');
    expect(nearestSnap(700, 0, h)).toBe('full');
  });

  it('lets a fast upward flick carry the sheet further', () => {
    expect(nearestSnap(150, -1500, h)).toBe('half');
    expect(nearestSnap(420, -2500, h)).toBe('full');
  });

  it('lets a fast downward flick collapse it', () => {
    expect(nearestSnap(736, 2000, h)).toBe('half');
    expect(nearestSnap(416, 2500, h)).toBe('peek');
  });
});
