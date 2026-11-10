import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does not apply stylesheets, so this guards the stacking order directly from the CSS source.
// Regression: on phones the pin preview card sat under the list sheet (z-index 1000 vs 1100), so tapping a pin
// seemed to do nothing. The sheet is `--z-ui`, the tab bar `--z-ui + 1`; the card must be above both.
const css = readFileSync(resolve(process.cwd(), 'src/features/map/MapCanvas.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function declarationsFor(selector: string): string | null {
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1].split(',').some((s) => s.trim() === selector)) return m[2];
  }
  return null;
}

describe('pin preview card stacking on phones', () => {
  const rule = declarationsFor(".sp-shell[data-bp='phone'] .sp-preview");

  it('has its own phone rule', () => {
    expect(rule).not.toBeNull();
  });

  it('is stacked above the list sheet and the tab bar', () => {
    const z = rule?.match(/z-index:\s*calc\(var\(--z-ui\)\s*\+\s*(\d+)\)/);
    expect(z, 'phone preview must set z-index: calc(var(--z-ui) + N)').not.toBeNull();
    expect(Number(z![1])).toBeGreaterThanOrEqual(2);
  });

  it('sits above the tab bar, not underneath it', () => {
    const bottom = rule?.match(/bottom:\s*calc\((\d+)px/);
    expect(bottom, 'phone preview must clear the tab bar with a calc(...) bottom offset').not.toBeNull();
    expect(Number(bottom![1])).toBeGreaterThanOrEqual(84); // tab bar: 76px tall including its margin
  });
});
