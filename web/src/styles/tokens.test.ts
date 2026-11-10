import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../lib/contrast';

// Read from disk (tests run from web/): Vitest returns an empty string for CSS `?raw` imports
// unless CSS processing is enabled, and import.meta.url is not a file: URL under jsdom.
const tokensCss = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

function vars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const marker = '@media (prefers-color-scheme: dark)';
const light = vars(tokensCss.slice(0, tokensCss.indexOf(marker)));
const dark = vars(tokensCss.slice(tokensCss.indexOf(marker)));

const PAIRS: Array<[string, string, number]> = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['on-primary', 'primary', 4.5],
  ['accent-text', 'accent-soft', 4.5],
  ['ok', 'surface', 4.5],
  ['danger', 'surface', 4.5],
];

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme contrast (WCAG AA)', (_name, t) => {
  it.each(PAIRS)('%s on %s ≥ %s:1', (fg, bg, min) => {
    expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });

  it('primary fill fill stops keep on-primary text readable', () => {
    const stops = t['primary-fill'].match(/#[0-9A-Fa-f]{6}/g) ?? [];
    expect(stops.length).toBeGreaterThanOrEqual(1);
    for (const stop of stops) expect(contrastRatio(t['on-primary'], stop)).toBeGreaterThanOrEqual(4.5);
  });
});
