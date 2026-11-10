import { cachedClusterIcon, cachedPinIcon, pinHtml } from './pin';

describe('pinHtml', () => {
  it('renders the category ring, glyph and colour variable', () => {
    const html = pinHtml('study');
    expect(html).toContain('sp-pin');
    expect(html).toContain('--cat: var(--cat-study)');
    expect(html).toContain('<svg');
    expect(html).not.toContain('sp-pin--selected');
  });

  it('marks the selected pin and carries the stagger index', () => {
    const html = pinHtml('fitness', { selected: true, index: 3 });
    expect(html).toContain('sp-pin--selected');
    expect(html).toContain('--i: 3');
  });

  it('uses a neutral glyph for unknown categories and never emits emoji', () => {
    const html = pinHtml('karaoke');
    expect(html).toContain('--cat: var(--muted)');
    expect(/\p{Extended_Pictographic}/u.test(html)).toBe(false);
  });
});

describe('pin hover and cache', () => {
  it('marks a hovered pin', () => {
    expect(pinHtml('study', { hovered: true })).toContain('sp-pin--hover');
  });
  it('returns the same icon instance for the same options so markers do not re-animate', () => {
    expect(cachedPinIcon('study', { index: 1 })).toBe(cachedPinIcon('study', { index: 1 }));
    expect(cachedPinIcon('study', { index: 1 })).not.toBe(cachedPinIcon('study', { index: 1, hovered: true }));
    expect(cachedClusterIcon(3)).toBe(cachedClusterIcon(3));
  });
});
