import { fitPadding, NO_INSETS, shellInsets, usableInsets, visibleShift } from './mapInsets';

describe('visibleShift', () => {
  it('is zero with nothing covering the map', () => {
    expect(visibleShift(NO_INSETS)).toEqual({ dx: 0, dy: 0 });
  });
  it('moves the target toward the middle of the part of the map that is actually visible', () => {
    // 200px of controls on top and a 300px sheet below: the visible band's centre is 50px below the screen centre
    expect(visibleShift({ top: 200, right: 0, bottom: 300, left: 0 })).toEqual({ dx: 0, dy: -50 });
    // a 400px side panel on the left: the visible area's centre is 200px right of the screen centre
    expect(visibleShift({ top: 0, right: 0, bottom: 0, left: 400 })).toEqual({ dx: 200, dy: 0 });
  });
});

describe('fitPadding', () => {
  it('adds a margin around the covered areas for Leaflet fitBounds', () => {
    expect(fitPadding({ top: 200, right: 0, bottom: 300, left: 400 })).toEqual({
      paddingTopLeft: [424, 224],
      paddingBottomRight: [24, 324],
    });
  });
});

describe('shellInsets', () => {
  it('phone: controls on top, the sheet below', () => {
    expect(shellInsets({ bp: 'phone', filtersBottom: 190, sheetVisible: 360 })).toEqual({ top: 190, right: 0, bottom: 360, left: 0 });
  });
  it('desktop and tablet: the side panel on the left, nothing else', () => {
    expect(shellInsets({ bp: 'desktop', filtersBottom: 0, sheetVisible: 0 })).toEqual({ top: 0, right: 0, bottom: 0, left: 412 });
    expect(shellInsets({ bp: 'tablet', filtersBottom: 0, sheetVisible: 0 })).toEqual({ top: 0, right: 0, bottom: 0, left: 352 });
  });
});

describe('usableInsets', () => {
  const size = { x: 390, y: 640 };
  it('keeps the insets on a typical small phone (about 640px tall with the sheet half open)', () => {
    const i = { top: 190, right: 0, bottom: 333, left: 0 }; // leaves a 117px band
    expect(usableInsets(i, size)).toBe(i);
  });
  it('drops them when practically no map would be left, so Leaflet does not zoom to its maximum', () => {
    expect(usableInsets({ top: 190, right: 0, bottom: 400, left: 0 }, size)).toEqual(NO_INSETS);
    expect(usableInsets({ top: 0, right: 0, bottom: 0, left: 340 }, size)).toEqual(NO_INSETS);
  });
});
