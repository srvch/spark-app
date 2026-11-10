import { pinHtml } from './pin';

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
