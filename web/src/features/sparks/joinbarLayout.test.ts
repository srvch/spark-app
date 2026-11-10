import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does not apply stylesheets, so this guards the layout invariant from the CSS source.
// Regression: on phones the Join bar was `position: sticky; bottom: 76px`, but the sheet body already pads its bottom
// by 96px to clear the tab bar, and sticky offsets are measured from the padding-free content edge. The two stacked,
// so on short screens the bar floated mid-page, slicing through the details instead of resting above the tab bar.
const css = readFileSync(resolve(process.cwd(), 'src/features/sparks/detail.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const shell = readFileSync(resolve(process.cwd(), 'src/styles/srvch.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function declarationsFor(source: string, selector: string): string | null {
  for (const m of source.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1].split(',').some((s) => s.trim() === selector)) return m[2];
  }
  return null;
}

describe('phone Join bar', () => {
  const rule = declarationsFor(css, ".sp-shell[data-bp='phone'] .sp-joinbar");

  it('is a sticky bar', () => {
    expect(rule).toMatch(/position:\s*sticky/);
  });

  it('rests at the content edge (the sheet body already reserves room for the tab bar)', () => {
    expect(rule).toMatch(/bottom:\s*0\s*;/);
  });

  it('relies on the sheet body padding that clears the tab bar', () => {
    const body = declarationsFor(shell, ".sp-sheet[data-snap='full'] .sp-sheet__body") ?? '';
    const pad = body.match(/padding-bottom:\s*calc\((\d+)px/);
    expect(pad).not.toBeNull();
    expect(Number(pad![1])).toBeGreaterThanOrEqual(84); // tab bar is 76px tall including its margin
  });

  describe('always at the end of the panel', () => {
    it('the detail column fills the available height, so a short page still reaches the bottom', () => {
      expect(declarationsFor(css, '.sp-detail')).toMatch(/min-height:\s*100%/);
    });

    it('the bar is pushed to the end of that column (auto top margin), not left mid-page', () => {
      expect(declarationsFor(css, '.sp-joinbar')).toMatch(/margin-top:\s*auto/);
    });
  });
});
