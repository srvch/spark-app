import { render } from '@testing-library/react';
import { ICONS, iconMarkup } from './icons';
import { Icon } from './Icon';
import { CATEGORY_META, CATEGORY_ORDER, categoryMeta, isCategory } from '../../lib/categories';

describe('Icon', () => {
  it('is decorative by default', () => {
    const { container } = render(<Icon name="search" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
  });

  it('becomes an image with a label', () => {
    const { getByRole } = render(<Icon name="bell" label="Notifications" size={28} />);
    const svg = getByRole('img', { name: 'Notifications' });
    expect(svg).toHaveAttribute('width', '28');
    expect(svg).not.toHaveAttribute('aria-hidden');
  });

  it('has drawn markup for every icon', () => {
    for (const [name, markup] of Object.entries(ICONS)) {
      expect(markup.length, name).toBeGreaterThan(10);
      expect(markup, name).not.toContain('<script');
    }
  });

  it('iconMarkup returns a complete svg string', () => {
    const html = iconMarkup('lock', 16, 2);
    expect(html.startsWith('<svg')).toBe(true);
    expect(html).toContain('width="16"');
    expect(html).toContain('stroke-width="2"');
    expect(html.endsWith('</svg>')).toBe(true);
  });
});

describe('categories', () => {
  it('maps every category to an existing icon and css variable', () => {
    expect(CATEGORY_ORDER).toEqual(['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer']);
    for (const c of CATEGORY_ORDER) {
      expect(ICONS[CATEGORY_META[c].icon]).toBeDefined();
      expect(CATEGORY_META[c].cssVar).toBe(`--cat-${c}`);
    }
  });

  it('falls back gracefully for unknown categories', () => {
    expect(isCategory('study')).toBe(true);
    expect(isCategory('karaoke')).toBe(false);
    expect(categoryMeta('karaoke')).toEqual({ label: 'karaoke', icon: 'compass', cssVar: '--muted' });
    expect(categoryMeta('cowork').label).toBe('Co-work');
  });
});
