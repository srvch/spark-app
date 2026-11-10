# Spark UI Redesign — Plan 1 of 3: Foundation, Shell, Map, Browse

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the plain Browse experience with the premium map-first shell: design tokens (Ink & Ember, automatic dark), the first design primitives, a persistent themed map, a responsive side panel / draggable phone bottom sheet, and the redesigned Browse list with filters, search and motion. All other screens keep working inside the new shell (legacy pages) until plan 2 replaces them.

**Architecture:** `AppShell` is a layout route that owns the persistent `MapCanvas` and the browse state; child routes render into a `SidePanel` (tablet/desktop) or a `Sheet` (phone). Styling is CSS variables (`styles/tokens.css`) plus component CSS using an `sp-` class prefix (so it coexists with the legacy `styles.css`). Motion uses `motion` (LazyMotion) for the sheet/panel and CSS keyframes for pin drop, row stagger, pulses and shimmer.

**Tech Stack:** React 18, Vite, TypeScript (strict), react-router 6, react-leaflet/Leaflet, `motion`, `@fontsource-variable/inter`, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-10-spark-ui-redesign-design.md`

**Prerequisite (controller, before Task 1):** the stopped server fix wave must be resolved by the owner (finish, commit, or discard the uncommitted edits in `server/`), and the working tree must be clean. Work then happens on a new branch `ui-redesign` cut from `build/spark-beta` (`git switch -c ui-redesign`). Web-only changes; nothing in `server/` is touched by this plan.

**Roadmap (separate plans, written after this one lands):**
- Plan 2: Spark detail (VenueCard, JoinBar, HostPanel, shared-element transition, report/block menu), Create dialog/page, sign-in card, inbox drawer/page, admin; remove legacy pages and `styles.css`; remaining primitives (Segmented, Field, Avatar, Toast, Dialog/Drawer via Radix).
- Plan 3: polish, three-viewport e2e, axe accessibility checks, reduced-motion test, screenshots, bundle comparison.

## Global Constraints

- **Working directory:** `/Users/saurav/Projects/spark/web` for all `npm`/`npx` commands. Tests: `npx vitest run`. Build: `npm run build` (runs `tsc --noEmit` first, so tests must type-check). Node 22.
- **Class prefix:** every new CSS class starts with `sp-` (BEM-ish: `sp-btn`, `sp-btn--primary`, `sp-sheet__grab`). Never restyle bare element selectors outside `base.css`. The legacy `styles.css` stays until plan 2 and must keep working.
- **Tokens (exact):** light `--bg #F6F2EC`, `--surface #FFFDFA`, `--surface-2 #EEE8DF`, `--border #E3DACD`, `--text #1A1715`, `--muted #6F675E`, `--primary #C8431B`, `--primary-fill linear-gradient(135deg,#CF4620,#B8380F)`, `--on-primary #FFFFFF`, `--accent-text #B4380F`, `--accent-soft #FBE6DC`, `--ok #3F8060`, `--danger #B4332A`; dark `--bg #0F0D0C`, `--surface #181513`, `--surface-2 #221E1B`, `--border #2D2824`, `--text #F4EEE6`, `--muted #A39A90`, `--primary #F26A3D`, `--primary-fill linear-gradient(135deg,#FF8A5B,#F2542D)`, `--on-primary #1A0B05`, `--accent-text #FF9A70`, `--accent-soft #3A1B10`, `--ok #66C08E`, `--danger #F08A82`. Category colours light/dark: fitness `#D9772B/#F09A4F`, study `#4F6FA8/#7B97CE`, cowork `#3E8E8A/#6CC0BB`, hobby `#B5567E/#E08AAE`, gaming `#7C68B8/#A895DC`, volunteer `#5E9370/#86C79A`.
- **Shape/space/motion:** radii 8/12/20/999; 4 px spacing grid; touch targets ≥ 44 px; easing `cubic-bezier(.2,.8,.2,1)`; durations 120/200/320 ms; springs: sheet `{stiffness:380,damping:36,mass:1}`, panel `{stiffness:420,damping:38}`; row stagger 45 ms capped at 8 rows; animate only `transform`/`opacity`.
- **Breakpoints:** phone < 720 px, tablet 720–1099, desktop ≥ 1100. Phone sheet snaps: peek 112 px, half 52 % of viewport height, full 92 %; default `half`. Panel widths: desktop 400 px, tablet 340 px.
- **No emoji in the UI**; icons come from the inline SVG set (`design/Icon`).
- **Privacy:** the UI only ever uses the server's fuzzed `lat`/`lng`; the selected Spark gets a 500 m translucent circle (`Circle radius={500}`).
- **Map tiles:** from env `VITE_MAP_TILES_LIGHT`, `VITE_MAP_TILES_DARK`, `VITE_MAP_ATTRIBUTION`; OSM standard tiles only when unset **and** `import.meta.env.DEV`; attribution always visible (top-right control).
- **Reduced motion/transparency:** all animation respects `prefers-reduced-motion`; `backdrop-filter` has an opaque fallback.
- **Behaviour that must survive (from the spec):** stale-response guard on the list, outside-Bengaluru and denied-location handling with the area picker, unread badge refetching on route change.
- **Decision recorded here:** the mockups' search pill is implemented as a client-side text filter over the loaded Sparks (title, area, category label); no server change.
- **Commits:** small commits per task; every commit message ends with the line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

---

## File Structure

```
web/
  package.json                      (+ motion, @fontsource-variable/inter; + "size" script)
  scripts/bundle-size.mjs
  .env.example
  src/
    main.tsx   App.tsx   env.d.ts   test-setup.ts   format.ts (+startLabel)
    styles/    tokens.css  base.css  motion.css  tokens.test.ts
    test/      matchMedia.ts
    lib/       contrast.ts  categories.ts  media.ts  useViewportHeight.ts  motion.ts  motionFeatures.ts  MotionRoot.tsx
    design/    index.ts
               Icon/{icons.ts,Icon.tsx,Icon.test.tsx}
               Button/{Button.tsx,LinkButton.tsx,Button.css,Button.test.tsx}
               Chip/{Chip.tsx,Chip.css,Chip.test.tsx}
               Badge/{Badge.tsx,Badge.css,Badge.test.tsx}
               CapacityBar/{CapacityBar.tsx,CapacityBar.css,CapacityBar.test.tsx}
               Skeleton/{Skeleton.tsx,Skeleton.css}
    features/
      map/     mapStyle.ts  pin.ts  MapCanvas.tsx  MapCanvas.css  + tests
      shell/   sheetSnap.ts  Sheet.tsx  SidePanel.tsx  TopActions.tsx  TabBar.tsx  useUnreadCount.ts
               ShellContext.ts  AppShell.tsx  LegacyPanel.tsx  shell.css  + tests
      sparks/  useBrowseState.ts  SparkRow.tsx  SparkList.tsx  BrowseFilters.tsx  BrowsePanel.tsx  sparks.css  + tests
    (removed at the end) components/{Layout,SparkCard,SparkMap}.tsx (+tests), pages/Browse.tsx (+test)
  e2e/       helpers.ts  happy-path.spec.ts (updated)  visual-smoke.spec.ts
```

---

### Task 1: Dependencies, tokens, base styles, fonts, contrast test, bundle baseline

**Files:**
- Modify: `web/package.json` (via npm), `web/src/main.tsx`, `web/src/test-setup.ts`
- Create: `web/src/styles/tokens.css`, `web/src/styles/base.css`, `web/src/styles/motion.css`, `web/src/lib/contrast.ts`, `web/src/styles/tokens.test.ts`, `web/src/test/matchMedia.ts`, `web/scripts/bundle-size.mjs`

**Interfaces:**
- Produces: CSS custom properties from the Global Constraints; `contrastRatio(a: string, b: string): number` (hex colours); `setViewport(opts: { width?: number; scheme?: 'light'|'dark'; reducedMotion?: boolean }): void` (installs/updates a `window.matchMedia` stub and notifies listeners); `npm run size` printing gzip sizes of `dist/assets/*.js`.

- [ ] **Step 1: Install dependencies**

Run: `cd /Users/saurav/Projects/spark/web && npm install motion @fontsource-variable/inter`
Expected: installs cleanly; `package.json` lists both. Then run `ls node_modules/@fontsource-variable/inter/*.css` and note which stylesheet declares only the `latin` subset (used in Step 6).

- [ ] **Step 2: Write the failing contrast test**

`web/src/lib/contrast.ts` does not exist yet. Create `web/src/styles/tokens.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import tokensCss from './tokens.css?raw';
import { contrastRatio } from '../lib/contrast';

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

  it('primary fill gradient stops keep on-primary text readable', () => {
    const stops = t['primary-fill'].match(/#[0-9A-Fa-f]{6}/g) ?? [];
    expect(stops).toHaveLength(2);
    for (const stop of stops) expect(contrastRatio(t['on-primary'], stop)).toBeGreaterThanOrEqual(4.5);
  });
});
```

Note: the dark block only overrides some variables; any variable read from `dark` that is absent there must be defined in the dark block (the test fails loudly otherwise via `undefined`).

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/styles/tokens.test.ts`
Expected: FAIL (cannot resolve `./tokens.css?raw` / `../lib/contrast`).

- [ ] **Step 4: Implement contrast util and tokens**

`web/src/lib/contrast.ts`:
```ts
function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
```

`web/src/styles/tokens.css`:
```css
:root {
  color-scheme: light dark;

  --bg: #F6F2EC;
  --surface: #FFFDFA;
  --surface-2: #EEE8DF;
  --border: #E3DACD;
  --text: #1A1715;
  --muted: #6F675E;
  --primary: #C8431B;
  --primary-fill: linear-gradient(135deg, #CF4620, #B8380F);
  --on-primary: #FFFFFF;
  --accent-text: #B4380F;
  --accent-soft: #FBE6DC;
  --ok: #3F8060;
  --danger: #B4332A;

  --cat-fitness: #D9772B;
  --cat-study: #4F6FA8;
  --cat-cowork: #3E8E8A;
  --cat-hobby: #B5567E;
  --cat-gaming: #7C68B8;
  --cat-volunteer: #5E9370;

  --glass: rgba(255, 253, 250, 0.82);
  --scrim: rgba(26, 23, 21, 0.38);
  --shadow-rest: 0 1px 2px rgba(26, 23, 21, 0.06), 0 4px 12px rgba(26, 23, 21, 0.06);
  --shadow-float: 0 8px 28px rgba(26, 23, 21, 0.16);
  --shadow-overlay: 0 24px 60px rgba(26, 23, 21, 0.28);

  --r-sm: 8px;
  --r-md: 12px;
  --r-lg: 20px;
  --r-pill: 999px;

  --s-1: 4px;
  --s-2: 8px;
  --s-3: 12px;
  --s-4: 16px;
  --s-5: 24px;
  --s-6: 32px;
  --s-7: 48px;

  --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
  --dur-fast: 120ms;
  --dur-base: 200ms;
  --dur-slow: 320ms;

  --font: 'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif;
  --z-ui: 1100;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0F0D0C;
    --surface: #181513;
    --surface-2: #221E1B;
    --border: #2D2824;
    --text: #F4EEE6;
    --muted: #A39A90;
    --primary: #F26A3D;
    --primary-fill: linear-gradient(135deg, #FF8A5B, #F2542D);
    --on-primary: #1A0B05;
    --accent-text: #FF9A70;
    --accent-soft: #3A1B10;
    --ok: #66C08E;
    --danger: #F08A82;

    --cat-fitness: #F09A4F;
    --cat-study: #7B97CE;
    --cat-cowork: #6CC0BB;
    --cat-hobby: #E08AAE;
    --cat-gaming: #A895DC;
    --cat-volunteer: #86C79A;

    --glass: rgba(24, 21, 19, 0.78);
    --scrim: rgba(0, 0, 0, 0.55);
    --shadow-rest: 0 1px 2px rgba(0, 0, 0, 0.5), 0 4px 12px rgba(0, 0, 0, 0.4);
    --shadow-float: 0 8px 28px rgba(0, 0, 0, 0.6);
    --shadow-overlay: 0 24px 60px rgba(0, 0, 0, 0.7);
  }
}

@supports not (backdrop-filter: blur(1px)) {
  :root { --glass: var(--surface); }
}

@media (prefers-reduced-transparency: reduce) {
  :root { --glass: var(--surface); }
}
```

`web/src/styles/base.css`:
```css
*, *::before, *::after { box-sizing: border-box; }
html, body, #root { height: 100%; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font);
  font-size: 14px;
  line-height: 1.45;
  font-feature-settings: 'tnum' 1, 'cv11' 1;
  -webkit-font-smoothing: antialiased;
}
h1, h2, h3 { letter-spacing: -0.02em; }
button, input, select, textarea { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: var(--r-sm); }
.sp-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
```

`web/src/styles/motion.css`:
```css
@keyframes sp-pin-drop {
  0% { opacity: 0; transform: translateY(-24px) scale(0.6); }
  60% { opacity: 1; transform: translateY(0) scale(1.12); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes sp-rise {
  0% { opacity: 0; transform: translateY(14px); }
  100% { opacity: 1; transform: none; }
}
@keyframes sp-ring {
  0% { transform: scale(0.8); opacity: 0.9; }
  100% { transform: scale(1.7); opacity: 0; }
}
@keyframes sp-glow {
  0%, 100% { box-shadow: 0 0 0 0 transparent; }
  50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent-text) 22%, transparent); }
}
@keyframes sp-shine {
  0%, 55% { transform: translateX(-160%) skewX(-18deg); }
  100% { transform: translateX(320%) skewX(-18deg); }
}
@keyframes sp-pulse {
  0% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.5); }
  70%, 100% { box-shadow: 0 0 0 14px rgba(59, 130, 246, 0); }
}
@keyframes sp-skeleton {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

- [ ] **Step 5: Add the matchMedia test helper and default it in test setup**

`web/src/test/matchMedia.ts`:
```ts
type Opts = { width?: number; scheme?: 'light' | 'dark'; reducedMotion?: boolean };

const state: Required<Opts> = { width: 1280, scheme: 'light', reducedMotion: false };
const listeners = new Set<{ mql: MediaQueryList; cb: () => void }>();

function evaluate(query: string): boolean {
  const min = query.match(/\(min-width:\s*(\d+)px\)/);
  if (min) return state.width >= Number(min[1]);
  if (/prefers-color-scheme:\s*dark/.test(query)) return state.scheme === 'dark';
  if (/prefers-color-scheme:\s*light/.test(query)) return state.scheme === 'light';
  if (/prefers-reduced-motion:\s*reduce/.test(query)) return state.reducedMotion;
  return false;
}

function install(): void {
  window.matchMedia = ((query: string) => {
    const mql = {
      media: query,
      get matches() {
        return evaluate(query);
      },
      onchange: null,
      addEventListener: (_: string, cb: () => void) => listeners.add({ mql: mql as unknown as MediaQueryList, cb }),
      removeEventListener: (_: string, cb: () => void) => {
        for (const l of listeners) if (l.cb === cb) listeners.delete(l);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
    return mql as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

export function setViewport(opts: Opts = {}): void {
  Object.assign(state, opts);
  if (opts.width !== undefined) Object.defineProperty(window, 'innerWidth', { value: opts.width, configurable: true });
  install();
  for (const l of [...listeners]) l.cb();
}
```

Replace `web/src/test-setup.ts` with:
```ts
import '@testing-library/jest-dom/vitest';
import { setViewport } from './test/matchMedia';

setViewport({ width: 1280, scheme: 'light', reducedMotion: false });
```

- [ ] **Step 6: Wire styles and fonts in `main.tsx`**

Replace `web/src/main.tsx` with (adjust the font import to the Latin-only stylesheet you found in Step 1, e.g. `@fontsource-variable/inter/wght.css` only if it already loads just what is needed; otherwise the package's latin file):
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/motion.css';
import { AuthProvider } from './auth';
import { AppRoutes } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
```
The legacy `styles.css` stays imported first so the new base/token layer overrides `body`; only the Latin subset of Inter must end up in `dist` (check in Step 8).

- [ ] **Step 7: Add the bundle-size script and npm script**

`web/scripts/bundle-size.mjs`:
```js
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = 'dist/assets';
const max = Number((process.argv.find((a) => a.startsWith('--max=')) ?? '').replace('--max=', '')) || 0;
const rows = readdirSync(dir)
  .filter((f) => f.endsWith('.js'))
  .map((file) => ({ file, kb: gzipSync(readFileSync(join(dir, file))).length / 1024 }))
  .sort((a, b) => b.kb - a.kb);

let total = 0;
for (const r of rows) {
  total += r.kb;
  console.log(`${r.kb.toFixed(1).padStart(8)} KB gz  ${r.file}`);
}
const entry = rows.find((r) => r.file.startsWith('index-'));
console.log(`\n${total.toFixed(1)} KB gz total JS` + (entry ? ` · entry ${entry.kb.toFixed(1)} KB gz` : ''));
if (max && entry && entry.kb > max) {
  console.error(`Entry chunk exceeds ${max} KB gz`);
  process.exit(1);
}
```
Add to `package.json` scripts: `"size": "node scripts/bundle-size.mjs"`.

- [ ] **Step 8: Run tests, build and record the baseline**

Run: `npx vitest run` — Expected: all existing tests plus `tokens.test.ts` pass (the contrast test must pass; if a ratio fails, report the pair and value, do not change the spec colours).
Run: `npm run build && npm run size` — Expected: build succeeds; the size script prints a table. Record the total and entry KB in your report as the **baseline**. Confirm `ls dist/assets | grep -i woff2` shows only the Latin Inter file(s).

- [ ] **Step 9: Commit**

```bash
git add web && git commit -m "feat(ui): design tokens, base styles, fonts, contrast test, bundle-size script"
```

---

### Task 2: Icon set

**Files:**
- Create: `web/src/design/Icon/icons.ts`, `web/src/design/Icon/Icon.tsx`, `web/src/design/Icon/Icon.test.tsx`, `web/src/lib/categories.ts`

**Interfaces:**
- Produces: `type IconName`; `ICONS: Record<IconName, string>` (inner SVG markup, stroke-based, 24×24 viewBox); `iconMarkup(name: IconName, size?: number, strokeWidth?: number): string`; `<Icon name size? label? className? style? strokeWidth? />`; `type Category = 'study'|'fitness'|'cowork'|'hobby'|'gaming'|'volunteer'`; `CATEGORY_ORDER: Category[]`; `CATEGORY_META: Record<Category, { label: string; icon: IconName; cssVar: string }>`; `isCategory(v: string): v is Category`; `categoryMeta(v: string): { label: string; icon: IconName; cssVar: string }`.

- [ ] **Step 1: Write the failing tests**

`web/src/design/Icon/Icon.test.tsx`:
```tsx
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
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/design/Icon` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the icon data, component and categories**

`web/src/design/Icon/icons.ts`:
```ts
export const ICONS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 21h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  'chevron-left': '<path d="m14.5 6-6 6 6 6"/>',
  'chevron-down': '<path d="m6 9.5 6 6 6-6"/>',
  'map-pin': '<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z"/><circle cx="12" cy="10" r="2.3"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  users: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M16 5.5a3.3 3.3 0 0 1 0 6.2M18 14.2a6 6 0 0 1 3 5.3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  bolt: '<path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5L13 3Z"/>',
  alert: '<path d="M12 4 3 19.5h18L12 4Z"/><path d="M12 10v4.5M12 17.2v.1"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  study: '<path d="M12 6.5C10 5 7 4.6 4 5v12.5c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5Z"/><path d="M12 6.5V19"/>',
  fitness: '<path d="M6.5 8v8M17.5 8v8M3.5 10v4M20.5 10v4M6.5 12h11"/>',
  cowork: '<rect x="5" y="6" width="14" height="9.5" rx="1.8"/><path d="M3 19h18"/>',
  hobby: '<path d="M9 17.5V6l9-2v11.5"/><circle cx="6.8" cy="17.5" r="2.2"/><circle cx="15.8" cy="15.5" r="2.2"/>',
  gaming: '<rect x="3" y="8" width="18" height="9" rx="4.5"/><path d="M8 10.8v3.4M6.3 12.5h3.4M15.5 11.5v.1M17.5 13.5v.1"/>',
  volunteer: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function iconMarkup(name: IconName, size = 20, strokeWidth = 1.75): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
```

`web/src/design/Icon/Icon.tsx`:
```tsx
import type { CSSProperties } from 'react';
import { ICONS, type IconName } from './icons';

export interface IconProps {
  name: IconName;
  size?: number;
  label?: string;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, label, className, style, strokeWidth = 1.75 }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={style}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
```
(The markup is a static, trusted constant; nothing user-supplied reaches `dangerouslySetInnerHTML`.)

`web/src/lib/categories.ts`:
```ts
import type { IconName } from '../design/Icon/icons';

export type Category = 'study' | 'fitness' | 'cowork' | 'hobby' | 'gaming' | 'volunteer';

export const CATEGORY_ORDER: Category[] = ['study', 'fitness', 'cowork', 'hobby', 'gaming', 'volunteer'];

export interface CategoryMeta {
  label: string;
  icon: IconName;
  cssVar: string;
}

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  study: { label: 'Study', icon: 'study', cssVar: '--cat-study' },
  fitness: { label: 'Fitness', icon: 'fitness', cssVar: '--cat-fitness' },
  cowork: { label: 'Co-work', icon: 'cowork', cssVar: '--cat-cowork' },
  hobby: { label: 'Hobby', icon: 'hobby', cssVar: '--cat-hobby' },
  gaming: { label: 'Gaming', icon: 'gaming', cssVar: '--cat-gaming' },
  volunteer: { label: 'Volunteer', icon: 'volunteer', cssVar: '--cat-volunteer' },
};

export function isCategory(v: string): v is Category {
  return (CATEGORY_ORDER as string[]).includes(v);
}

export function categoryMeta(v: string): CategoryMeta {
  return isCategory(v) ? CATEGORY_META[v] : { label: v, icon: 'compass', cssVar: '--muted' };
}
```

- [ ] **Step 4: Run tests, typecheck, commit**

Run: `npx vitest run src/design/Icon && npm run build` — Expected: PASS; build succeeds.
```bash
git add web && git commit -m "feat(ui): inline SVG icon set and category metadata"
```

---

### Task 3: Button, Chip, Badge

**Files:**
- Create: `web/src/design/Button/{Button.tsx,LinkButton.tsx,Button.css,Button.test.tsx}`, `web/src/design/Chip/{Chip.tsx,Chip.css,Chip.test.tsx}`, `web/src/design/Badge/{Badge.tsx,Badge.css,Badge.test.tsx}`, `web/src/design/index.ts`

**Interfaces:**
- Consumes: `Icon`, `IconName`, `categoryMeta`.
- Produces: `buttonClass(variant?, size?, extra?): string`; `<Button variant? size? icon? loading? …buttonProps />`; `<LinkButton to variant? size? icon? …/>` (react-router `Link`); `<Chip selected? onClick? icon? category? className?>`; `<Badge tone? icon?>` with `tone: 'soon'|'ok'|'info'|'muted'|'danger'`; `design/index.ts` re-exports everything in `design/`.

- [ ] **Step 1: Write the failing tests**

`web/src/design/Button/Button.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { Button, buttonClass } from './Button';
import { LinkButton } from './LinkButton';

describe('Button', () => {
  it('renders a primary medium button by default and defaults type=button', () => {
    render(<Button>Join Spark</Button>);
    const b = screen.getByRole('button', { name: 'Join Spark' });
    expect(b).toHaveClass('sp-btn', 'sp-btn--primary', 'sp-btn--md');
    expect(b).toHaveAttribute('type', 'button');
  });

  it('calls onClick and is blocked while loading', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Button onClick={onClick} loading>Go</Button>);
    const b = screen.getByRole('button', { name: 'Go' });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('aria-busy', 'true');
  });

  it('renders a leading icon', () => {
    const { container } = render(<Button icon="plus">Create</Button>);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('buttonClass composes variant, size and extra classes', () => {
    expect(buttonClass('ghost', 'sm', 'x')).toBe('sp-btn sp-btn--ghost sp-btn--sm x');
  });

  it('LinkButton renders an anchor with button styling', () => {
    render(<MemoryRouter><LinkButton to="/create" icon="plus">Create Spark</LinkButton></MemoryRouter>);
    const a = screen.getByRole('link', { name: 'Create Spark' });
    expect(a).toHaveAttribute('href', '/create');
    expect(a).toHaveClass('sp-btn', 'sp-btn--primary');
  });
});
```

`web/src/design/Chip/Chip.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { Chip } from './Chip';

describe('Chip', () => {
  it('is a toggle button when clickable, exposing pressed state', async () => {
    const onClick = vi.fn();
    render(<Chip selected onClick={onClick}>Study</Chip>);
    const b = screen.getByRole('button', { name: 'Study' });
    expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(b).toHaveClass('sp-chip--on');
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalled();
  });

  it('is a plain span without onClick', () => {
    render(<Chip>Fitness</Chip>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Fitness').closest('.sp-chip')).toBeInTheDocument();
  });

  it('applies the category colour variable', () => {
    const { container } = render(<Chip category="study">Study</Chip>);
    const el = container.querySelector('.sp-chip') as HTMLElement;
    expect(el.style.getPropertyValue('--cat')).toBe('var(--cat-study)');
    expect(el).toHaveClass('sp-chip--cat');
  });
});
```

`web/src/design/Badge/Badge.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { Badge } from './Badge';

describe('Badge', () => {
  it('renders the tone class and text', () => {
    render(<Badge tone="soon">in 42 min</Badge>);
    expect(screen.getByText('in 42 min').closest('.sp-badge')).toHaveClass('sp-badge--soon');
  });

  it('defaults to muted and can show an icon', () => {
    const { container } = render(<Badge icon="check">Joined</Badge>);
    expect(container.querySelector('.sp-badge')).toHaveClass('sp-badge--muted');
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/design` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement components and CSS**

`web/src/design/Button/Button.tsx`:
```tsx
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = ''): string {
  return ['sp-btn', `sp-btn--${variant}`, `sp-btn--${size}`, extra].filter(Boolean).join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  loading?: boolean;
  children?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 18} />}
      {children}
    </button>
  );
}
```

`web/src/design/Button/LinkButton.tsx`:
```tsx
import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import { buttonClass, type ButtonSize, type ButtonVariant } from './Button';

export interface LinkButtonProps extends Omit<LinkProps, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  className?: string;
  children?: ReactNode;
}

export function LinkButton({ variant = 'primary', size = 'md', icon, className, children, ...rest }: LinkButtonProps) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 18} />}
      {children}
    </Link>
  );
}
```

`web/src/design/Button/Button.css`:
```css
.sp-btn {
  position: relative;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  font-weight: 700;
  line-height: 1;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  min-height: 44px;
  padding: 0 18px;
  margin: 0;
  width: auto;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-base) var(--ease-out),
    background-color var(--dur-base) var(--ease-out);
}
.sp-btn--sm { min-height: 36px; padding: 0 12px; font-size: 13px; }
.sp-btn--lg { min-height: 52px; padding: 0 24px; font-size: 16px; border-radius: 14px; }

.sp-btn--primary {
  background: var(--primary-fill);
  color: var(--on-primary);
  box-shadow: 0 8px 18px color-mix(in srgb, var(--primary) 32%, transparent);
}
.sp-btn--primary::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 40%;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, 0.4), transparent);
  transform: translateX(-160%) skewX(-18deg);
  animation: sp-shine 4.4s ease-in-out infinite;
  pointer-events: none;
}
.sp-btn--primary:hover { transform: translateY(-2px) scale(1.02); box-shadow: 0 12px 26px color-mix(in srgb, var(--primary) 42%, transparent); }
.sp-btn--secondary { background: var(--surface-2); color: var(--text); border-color: var(--border); }
.sp-btn--secondary:hover { transform: translateY(-1px); }
.sp-btn--ghost { background: transparent; color: var(--primary); }
.sp-btn--ghost:hover { background: var(--accent-soft); }
.sp-btn--danger { background: color-mix(in srgb, var(--danger) 14%, var(--surface)); color: var(--danger); }
.sp-btn:active { transform: scale(0.97); }
.sp-btn:disabled { opacity: 0.55; cursor: not-allowed; transform: none; box-shadow: none; }
.sp-btn:disabled::after { display: none; }
```

`web/src/design/Chip/Chip.tsx`:
```tsx
import type { CSSProperties, ReactNode } from 'react';
import { categoryMeta } from '../../lib/categories';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import './Chip.css';

export interface ChipProps {
  children: ReactNode;
  icon?: IconName;
  category?: string;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Chip({ children, icon, category, selected, onClick, className }: ChipProps) {
  const style = category ? ({ '--cat': `var(${categoryMeta(category).cssVar})` } as CSSProperties) : undefined;
  const cls = ['sp-chip', selected && 'sp-chip--on', category && 'sp-chip--cat', className].filter(Boolean).join(' ');
  const content = (
    <>
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} style={style} aria-pressed={!!selected} onClick={onClick}>
      {content}
    </button>
  ) : (
    <span className={cls} style={style}>
      {content}
    </span>
  );
}
```

`web/src/design/Chip/Chip.css`:
```css
.sp-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border-radius: var(--r-pill);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
  font-size: 13px;
  white-space: nowrap;
  margin: 0;
  width: auto;
}
button.sp-chip { cursor: pointer; transition: transform var(--dur-fast) var(--ease-out), background-color var(--dur-base); }
button.sp-chip:hover { transform: translateY(-1px); }
button.sp-chip:active { transform: scale(0.96); }
.sp-chip--cat { color: var(--cat); background: color-mix(in srgb, var(--cat) 16%, var(--surface)); border-color: transparent; }
.sp-chip--on { background: var(--text); color: var(--bg); border-color: var(--text); }
```

`web/src/design/Badge/Badge.tsx`:
```tsx
import type { ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import type { IconName } from '../Icon/icons';
import './Badge.css';

export type BadgeTone = 'soon' | 'ok' | 'info' | 'muted' | 'danger';

export function Badge({ tone = 'muted', icon, children }: { tone?: BadgeTone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`sp-badge sp-badge--${tone}`}>
      {icon && <Icon name={icon} size={12} strokeWidth={2.2} />}
      {children}
    </span>
  );
}
```

`web/src/design/Badge/Badge.css`:
```css
.sp-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: var(--r-pill);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.sp-badge--soon { color: var(--accent-text); background: var(--accent-soft); animation: sp-glow 2.4s ease-in-out infinite; }
.sp-badge--ok { color: var(--ok); background: color-mix(in srgb, var(--ok) 16%, var(--surface)); }
.sp-badge--info { color: var(--primary); background: var(--accent-soft); }
.sp-badge--muted { color: var(--muted); background: var(--surface-2); }
.sp-badge--danger { color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, var(--surface)); }
```

`web/src/design/index.ts`:
```ts
export { Icon } from './Icon/Icon';
export { ICONS, iconMarkup, type IconName } from './Icon/icons';
export { Button, buttonClass, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button/Button';
export { LinkButton } from './Button/LinkButton';
export { Chip } from './Chip/Chip';
export { Badge, type BadgeTone } from './Badge/Badge';
export { CapacityBar } from './CapacityBar/CapacityBar';
export { Skeleton } from './Skeleton/Skeleton';
```
(`CapacityBar` and `Skeleton` are created in Task 4; create the index in Task 4 Step 3 instead if `tsc` complains now — the index must be committed only once all exports resolve.)

- [ ] **Step 4: Run tests and commit**

Run: `npx vitest run src/design/Button src/design/Chip src/design/Badge` — Expected: PASS.
```bash
git add web/src/design/Button web/src/design/Chip web/src/design/Badge && git commit -m "feat(ui): Button, LinkButton, Chip and Badge primitives"
```

---

### Task 4: CapacityBar, Skeleton, design index

**Files:**
- Create: `web/src/design/CapacityBar/{CapacityBar.tsx,CapacityBar.css,CapacityBar.test.tsx}`, `web/src/design/Skeleton/{Skeleton.tsx,Skeleton.css}`, `web/src/design/index.ts` (from Task 3)

**Interfaces:**
- Produces: `<CapacityBar joined capacity compact? showLabel? />` (label text `"{joined} of {capacity} joined"`, segments with `role="img"`); `<Skeleton width? height? radius? />`.

- [ ] **Step 1: Write the failing test**

`web/src/design/CapacityBar/CapacityBar.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { CapacityBar } from './CapacityBar';

describe('CapacityBar', () => {
  it('shows one segment per seat with the joined ones filled, and a text label', () => {
    const { container } = render(<CapacityBar joined={3} capacity={6} />);
    expect(container.querySelectorAll('.sp-cap__segs i')).toHaveLength(6);
    expect(container.querySelectorAll('.sp-cap__segs i.is-filled')).toHaveLength(3);
    expect(screen.getByRole('img', { name: '3 of 6 joined' })).toBeInTheDocument();
    expect(screen.getByText('3 of 6 joined')).toBeInTheDocument();
  });

  it('marks a full Spark and clamps over-full counts', () => {
    const { container } = render(<CapacityBar joined={9} capacity={4} />);
    expect(container.querySelector('.sp-cap')).toHaveClass('sp-cap--full');
    expect(container.querySelectorAll('.sp-cap__segs i.is-filled')).toHaveLength(4);
    expect(screen.getByRole('img', { name: '4 of 4 joined' })).toBeInTheDocument();
  });

  it('can hide the label for compact rows', () => {
    const { container } = render(<CapacityBar joined={1} capacity={2} compact showLabel={false} />);
    expect(container.querySelector('.sp-cap')).toHaveClass('sp-cap--compact');
    expect(container.querySelector('.sp-cap__label')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/design/CapacityBar` — Expected: FAIL.

- [ ] **Step 3: Implement**

`web/src/design/CapacityBar/CapacityBar.tsx`:
```tsx
import type { CSSProperties } from 'react';
import './CapacityBar.css';

export interface CapacityBarProps {
  joined: number;
  capacity: number;
  compact?: boolean;
  showLabel?: boolean;
}

export function CapacityBar({ joined, capacity, compact = false, showLabel = true }: CapacityBarProps) {
  const total = Math.max(1, Math.min(capacity, 20));
  const filled = Math.max(0, Math.min(joined, total));
  const full = filled >= total;
  const label = `${filled} of ${capacity} joined`;
  return (
    <div className={['sp-cap', compact && 'sp-cap--compact', full && 'sp-cap--full'].filter(Boolean).join(' ')}>
      <div className="sp-cap__segs" role="img" aria-label={label}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < filled ? 'is-filled' : undefined} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      {showLabel && <span className="sp-cap__label">{label}</span>}
    </div>
  );
}
```

`web/src/design/CapacityBar/CapacityBar.css`:
```css
.sp-cap { display: flex; flex-direction: column; gap: 4px; }
.sp-cap__segs { display: flex; gap: 3px; }
.sp-cap__segs i { flex: 1; min-width: 6px; height: 6px; border-radius: 9px; background: var(--border); transform-origin: left; }
.sp-cap__segs i.is-filled { background: var(--primary-fill); animation: sp-rise var(--dur-slow) var(--ease-out) both; animation-delay: calc(var(--i) * 45ms); }
.sp-cap--compact .sp-cap__segs { gap: 2px; justify-content: flex-end; }
.sp-cap--compact .sp-cap__segs i { flex: none; width: 9px; height: 4px; min-width: 0; }
.sp-cap--full .sp-cap__segs i.is-filled { background: var(--muted); }
.sp-cap__label { color: var(--muted); font-size: 12px; }
```

`web/src/design/Skeleton/Skeleton.tsx`:
```tsx
import type { CSSProperties } from 'react';
import './Skeleton.css';

export function Skeleton({ width = '100%', height = 16, radius = 8 }: { width?: number | string; height?: number | string; radius?: number }) {
  const style: CSSProperties = { width, height, borderRadius: radius };
  return <div className="sp-skel" style={style} aria-hidden="true" />;
}
```

`web/src/design/Skeleton/Skeleton.css`:
```css
.sp-skel {
  background: linear-gradient(90deg, var(--surface-2) 25%, color-mix(in srgb, var(--surface-2) 60%, var(--surface)) 50%, var(--surface-2) 75%);
  background-size: 200% 100%;
  animation: sp-skeleton 1.6s linear infinite;
}
```

Create `web/src/design/index.ts` exactly as in Task 3 Step 3 if it is not committed yet.

- [ ] **Step 4: Run tests and commit**

Run: `npx vitest run src/design && npm run build` — Expected: PASS; build succeeds.
```bash
git add web && git commit -m "feat(ui): CapacityBar and Skeleton primitives, design index"
```

---

### Task 5: Media hooks, motion presets and MotionRoot

**Files:**
- Create: `web/src/lib/media.ts`, `web/src/lib/media.test.tsx`, `web/src/lib/useViewportHeight.ts`, `web/src/lib/motion.ts`, `web/src/lib/motion.test.ts`, `web/src/lib/motionFeatures.ts`, `web/src/lib/MotionRoot.tsx`

**Interfaces:**
- Produces: `useMediaQuery(query, fallback?)`, `useColorScheme(): 'light'|'dark'`, `usePrefersReducedMotion(): boolean`, `type Breakpoint = 'phone'|'tablet'|'desktop'`, `BREAKPOINTS`, `useBreakpoint(): Breakpoint`; `useViewportHeight(): number`; `SPRING_SHEET`, `SPRING_PANEL`, `EASE_OUT`, `DURATION`, `staggerDelay(index: number): number` (seconds, max 7 steps of 0.045); `<MotionRoot>` (LazyMotion + MotionConfig reducedMotion="user").

- [ ] **Step 1: Write the failing tests**

`web/src/lib/media.test.tsx`:
```tsx
import { act, renderHook } from '@testing-library/react';
import { setViewport } from '../test/matchMedia';
import { useBreakpoint, useColorScheme, usePrefersReducedMotion } from './media';

afterEach(() => setViewport({ width: 1280, scheme: 'light', reducedMotion: false }));

describe('media hooks', () => {
  it.each([
    [390, 'phone'],
    [719, 'phone'],
    [720, 'tablet'],
    [1099, 'tablet'],
    [1100, 'desktop'],
    [1440, 'desktop'],
  ])('width %i → %s', (width, expected) => {
    setViewport({ width });
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe(expected);
  });

  it('reacts to viewport changes', () => {
    setViewport({ width: 1280 });
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe('desktop');
    act(() => setViewport({ width: 500 }));
    expect(result.current).toBe('phone');
  });

  it('tracks colour scheme and reduced motion', () => {
    const scheme = renderHook(() => useColorScheme());
    const reduce = renderHook(() => usePrefersReducedMotion());
    expect(scheme.result.current).toBe('light');
    expect(reduce.result.current).toBe(false);
    act(() => setViewport({ scheme: 'dark', reducedMotion: true }));
    expect(scheme.result.current).toBe('dark');
    expect(reduce.result.current).toBe(true);
  });
});
```

`web/src/lib/motion.test.ts`:
```ts
import { DURATION, EASE_OUT, SPRING_PANEL, SPRING_SHEET, staggerDelay } from './motion';

describe('motion presets', () => {
  it('exposes the spec springs, easing and durations', () => {
    expect(SPRING_SHEET).toEqual({ type: 'spring', stiffness: 380, damping: 36, mass: 1 });
    expect(SPRING_PANEL).toEqual({ type: 'spring', stiffness: 420, damping: 38 });
    expect(EASE_OUT).toEqual([0.2, 0.8, 0.2, 1]);
    expect(DURATION).toEqual({ fast: 0.12, base: 0.2, slow: 0.32 });
  });

  it('staggers 45 ms per row and caps at 8 rows', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBeCloseTo(0.045);
    expect(staggerDelay(7)).toBeCloseTo(0.315);
    expect(staggerDelay(20)).toBeCloseTo(0.315);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/lib` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`web/src/lib/media.ts`:
```ts
import { useCallback, useSyncExternalStore } from 'react';

export type Breakpoint = 'phone' | 'tablet' | 'desktop';
export const BREAKPOINTS = { tablet: 720, desktop: 1100 } as const;

const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    [query],
  );
  const getSnapshot = () => (hasMatchMedia() ? window.matchMedia(query).matches : fallback);
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}

export function useBreakpoint(): Breakpoint {
  const desktop = useMediaQuery(`(min-width: ${BREAKPOINTS.desktop}px)`, true);
  const tablet = useMediaQuery(`(min-width: ${BREAKPOINTS.tablet}px)`, true);
  return desktop ? 'desktop' : tablet ? 'tablet' : 'phone';
}

export function useColorScheme(): 'light' | 'dark' {
  return useMediaQuery('(prefers-color-scheme: dark)') ? 'dark' : 'light';
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
```

`web/src/lib/useViewportHeight.ts`:
```ts
import { useSyncExternalStore } from 'react';

function subscribe(cb: () => void) {
  window.addEventListener('resize', cb);
  window.addEventListener('orientationchange', cb);
  return () => {
    window.removeEventListener('resize', cb);
    window.removeEventListener('orientationchange', cb);
  };
}

export function useViewportHeight(): number {
  return useSyncExternalStore(subscribe, () => window.innerHeight, () => 800);
}
```

`web/src/lib/motion.ts`:
```ts
export const SPRING_SHEET = { type: 'spring', stiffness: 380, damping: 36, mass: 1 } as const;
export const SPRING_PANEL = { type: 'spring', stiffness: 420, damping: 38 } as const;
export const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;
export const DURATION = { fast: 0.12, base: 0.2, slow: 0.32 } as const;

/** Seconds of delay for the nth row in a staggered list (45 ms steps, capped at 8 rows). */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), 7) * 0.045;
}
```

`web/src/lib/motionFeatures.ts`:
```ts
import { domMax } from 'motion/react';

export default domMax;
```

`web/src/lib/MotionRoot.tsx`:
```tsx
import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';

const loadFeatures = () => import('./motionFeatures').then((m) => m.default);

export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
```
Wrap the app in `MotionRoot` in `main.tsx` (inside `AuthProvider`, around `AppRoutes`) — edit `main.tsx` to add `import { MotionRoot } from './lib/MotionRoot';` and `<MotionRoot><AppRoutes /></MotionRoot>`.

- [ ] **Step 4: Run tests, build, commit**

Run: `npx vitest run src/lib && npm run build` — Expected: PASS; build succeeds (a separate `motionFeatures-*.js` chunk appears).
```bash
git add web && git commit -m "feat(ui): media hooks, motion presets and MotionRoot"
```

---

### Task 6: Map style, pins and MapCanvas

**Files:**
- Create: `web/src/env.d.ts`, `web/.env.example`, `web/src/features/map/{mapStyle.ts,mapStyle.test.ts,pin.ts,pin.test.ts,MapCanvas.tsx,MapCanvas.css,MapCanvas.test.tsx}`

**Interfaces:**
- Consumes: `useColorScheme`, `usePrefersReducedMotion`, `iconMarkup`, `Category`/`isCategory`, `SparkSummary`.
- Produces: `resolveTiles(scheme, env?): TileConfig | null`; `pinHtml(category: string, opts?: { selected?: boolean; index?: number }): string`; `pinIcon(category, opts?)` (Leaflet `divIcon`); `<MapCanvas sparks selectedId? center userLocation? onSelect />` where `center: { lat: number; lng: number }`, `userLocation: { lat; lng } | null`, `onSelect(id: string): void`.

- [ ] **Step 1: Write the failing tests**

`web/src/features/map/mapStyle.test.ts`:
```ts
import { resolveTiles } from './mapStyle';

describe('resolveTiles', () => {
  it('uses the configured light and dark URLs', () => {
    const env = { VITE_MAP_TILES_LIGHT: 'https://t/light/{z}/{x}/{y}.png', VITE_MAP_TILES_DARK: 'https://t/dark/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('light', env)?.url).toBe('https://t/light/{z}/{x}/{y}.png');
    expect(resolveTiles('dark', env)?.url).toBe('https://t/dark/{z}/{x}/{y}.png');
  });

  it('defaults the attribution and honours an override', () => {
    const base = { VITE_MAP_TILES_LIGHT: 'https://t/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('light', base)?.attribution).toBe('© OpenStreetMap contributors © CARTO');
    expect(resolveTiles('light', { ...base, VITE_MAP_ATTRIBUTION: '© Me' })?.attribution).toBe('© Me');
  });

  it('falls back to OpenStreetMap only in development', () => {
    expect(resolveTiles('light', { DEV: true })?.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(resolveTiles('dark', { DEV: true })?.attribution).toBe('© OpenStreetMap contributors');
  });

  it('returns null in production when nothing is configured', () => {
    expect(resolveTiles('light', { DEV: false })).toBeNull();
  });

  it('falls back to the light URL when only light is configured', () => {
    const env = { VITE_MAP_TILES_LIGHT: 'https://t/light/{z}/{x}/{y}.png', DEV: false };
    expect(resolveTiles('dark', env)?.url).toBe('https://t/light/{z}/{x}/{y}.png');
  });
});
```

`web/src/features/map/pin.test.ts`:
```ts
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
```

`web/src/features/map/MapCanvas.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="leaflet">{children}</div>,
  TileLayer: (p: { url: string }) => <div data-testid="tiles" data-url={p.url} />,
  AttributionControl: () => <div data-testid="attribution" />,
  Marker: (p: { position: [number, number]; eventHandlers?: { click?: () => void } }) => (
    <button data-testid="marker" data-lat={p.position[0]} onClick={p.eventHandlers?.click}>
      pin
    </button>
  ),
  Circle: (p: { radius: number }) => <div data-testid="circle" data-radius={p.radius} />,
  useMap: () => ({ flyTo: vi.fn(), setView: vi.fn(), getZoom: () => 13 }),
}));

import { MapCanvas } from './MapCanvas';

const spark = (id: string, lat: number): SparkSummary => ({
  id, title: id, category: 'study', areaLabel: 'X', startsAt: '2026-11-10T12:00:00Z', endsAt: '2026-11-10T13:00:00Z',
  capacity: 6, joinMode: 'instant', joinedCount: 1, lat, lng: 77.6, distanceM: 100,
});

describe('MapCanvas', () => {
  it('renders a pin per Spark at its fuzzed coordinates and reports selection', async () => {
    const onSelect = vi.fn();
    render(<MapCanvas sparks={[spark('a', 12.97), spark('b', 12.98)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={onSelect} />);
    const markers = screen.getAllByTestId('marker');
    expect(markers).toHaveLength(2);
    expect(markers[0]).toHaveAttribute('data-lat', '12.97');
    await userEvent.click(markers[1]);
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('draws the 500 m approximate-area circle only for the selected Spark', () => {
    const { rerender } = render(<MapCanvas sparks={[spark('a', 12.97)]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.queryByTestId('circle')).not.toBeInTheDocument();
    rerender(<MapCanvas sparks={[spark('a', 12.97)]} selectedId="a" center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.getByTestId('circle')).toHaveAttribute('data-radius', '500');
  });

  it('adds a marker for the user location', () => {
    render(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={{ lat: 12.9, lng: 77.6 }} onSelect={() => {}} />);
    expect(screen.getAllByTestId('marker')).toHaveLength(1);
  });

  it('renders tiles and attribution in development', () => {
    render(<MapCanvas sparks={[]} center={{ lat: 12.97, lng: 77.59 }} userLocation={null} onSelect={() => {}} />);
    expect(screen.getByTestId('tiles')).toBeInTheDocument();
    expect(screen.getByTestId('attribution')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/features/map` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`web/src/env.d.ts`:
```ts
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MAP_TILES_LIGHT?: string;
  readonly VITE_MAP_TILES_DARK?: string;
  readonly VITE_MAP_ATTRIBUTION?: string;
}
```

`web/.env.example`:
```
# Map tiles (CARTO Positron / Dark Matter or any XYZ provider). Copy to .env.local.
# Take the exact URL format, including the free API key, from CARTO's current basemap documentation,
# and confirm their commercial terms before launch. Without these, development falls back to OSM tiles;
# a production build without them shows no tiles.
VITE_MAP_TILES_LIGHT=
VITE_MAP_TILES_DARK=
VITE_MAP_ATTRIBUTION=© OpenStreetMap contributors © CARTO
```

`web/src/features/map/mapStyle.ts`:
```ts
export interface TileConfig {
  url: string;
  attribution: string;
}

type Env = {
  VITE_MAP_TILES_LIGHT?: string;
  VITE_MAP_TILES_DARK?: string;
  VITE_MAP_ATTRIBUTION?: string;
  DEV?: boolean;
};

const DEFAULT_ATTRIBUTION = '© OpenStreetMap contributors © CARTO';

export function resolveTiles(scheme: 'light' | 'dark', env: Env = import.meta.env): TileConfig | null {
  const url = (scheme === 'dark' ? env.VITE_MAP_TILES_DARK : env.VITE_MAP_TILES_LIGHT) || env.VITE_MAP_TILES_LIGHT;
  if (url) return { url, attribution: env.VITE_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION };
  if (env.DEV) return { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors' };
  return null;
}
```

`web/src/features/map/pin.ts`:
```ts
import { divIcon, type DivIcon } from 'leaflet';
import { iconMarkup } from '../../design/Icon/icons';
import { categoryMeta } from '../../lib/categories';

export interface PinOptions {
  selected?: boolean;
  index?: number;
}

export function pinHtml(category: string, { selected = false, index = 0 }: PinOptions = {}): string {
  const meta = categoryMeta(category);
  const size = selected ? 18 : 15;
  return (
    `<div class="sp-pin${selected ? ' sp-pin--selected' : ''}" style="--cat: var(${meta.cssVar}); --i: ${index}">` +
    `<span class="sp-pin__ring">${iconMarkup(meta.icon, size, 2)}</span></div>`
  );
}

export function pinIcon(category: string, opts: PinOptions = {}): DivIcon {
  const s = opts.selected ? 44 : 34;
  return divIcon({ className: 'sp-pin-wrap', html: pinHtml(category, opts), iconSize: [s, s], iconAnchor: [s / 2, s / 2] });
}

export const userIcon: DivIcon = divIcon({
  className: 'sp-me-wrap',
  html: '<span class="sp-me"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});
```

`web/src/features/map/MapCanvas.tsx`:
```tsx
import { useEffect, useMemo } from 'react';
import { AttributionControl, Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import type { SparkSummary } from '../../format';
import { useColorScheme, usePrefersReducedMotion } from '../../lib/media';
import { resolveTiles } from './mapStyle';
import { pinIcon, userIcon } from './pin';
import './MapCanvas.css';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapCanvasProps {
  sparks: SparkSummary[];
  selectedId?: string | null;
  center: LatLng;
  userLocation: LatLng | null;
  onSelect: (id: string) => void;
}

function MapController({ center, selected }: { center: LatLng; selected?: SparkSummary }) {
  const map = useMap();
  const reduce = usePrefersReducedMotion();

  useEffect(() => {
    if (!selected) return;
    const zoom = Math.max(map.getZoom(), 14);
    if (reduce) map.setView([selected.lat, selected.lng], zoom, { animate: false });
    else map.flyTo([selected.lat, selected.lng], zoom, { duration: 0.6 });
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selected) return;
    map.setView([center.lat, center.lng], map.getZoom(), { animate: !reduce });
  }, [center.lat, center.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

export function MapCanvas({ sparks, selectedId = null, center, userLocation, onSelect }: MapCanvasProps) {
  const scheme = useColorScheme();
  const tiles = useMemo(() => resolveTiles(scheme), [scheme]);
  const selected = sparks.find((s) => s.id === selectedId);

  return (
    <div className="sp-map" data-testid="map-canvas">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={13}
        zoomControl={false}
        attributionControl={false}
        className="sp-map__leaflet"
      >
        {tiles && <TileLayer key={scheme} url={tiles.url} attribution={tiles.attribution} />}
        <AttributionControl position="topright" prefix={false} />
        <MapController center={center} selected={selected} />
        {userLocation && <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} interactive={false} />}
        {sparks.map((s, i) => (
          <Marker
            key={`${s.id}:${s.id === selectedId}`}
            position={[s.lat, s.lng]}
            icon={pinIcon(s.category, { selected: s.id === selectedId, index: i })}
            keyboard
            title={s.title}
            eventHandlers={{ click: () => onSelect(s.id) }}
          />
        ))}
        {selected && <Circle center={[selected.lat, selected.lng]} radius={500} pathOptions={{ className: 'sp-radius', weight: 1.5 }} />}
      </MapContainer>
      {!tiles && (
        <p className="sp-map__notice" role="status">
          Map tiles are not configured.
        </p>
      )}
    </div>
  );
}
```

`web/src/features/map/MapCanvas.css`:
```css
.sp-map { position: absolute; inset: 0; background: var(--bg); }
.sp-map__leaflet { position: absolute; inset: 0; background: var(--bg); font-family: var(--font); }
.sp-map__notice { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); margin: 0; padding: 8px 14px; border-radius: var(--r-pill); background: var(--glass); color: var(--muted); }
.sp-map .leaflet-control-attribution { background: var(--glass); color: var(--muted); border-radius: var(--r-pill); padding: 2px 10px; font-size: 10px; margin: 0 12px 0 0; }
.sp-map .leaflet-control-attribution a { color: var(--muted); }
.sp-map .leaflet-container { cursor: grab; }

.sp-pin-wrap, .sp-me-wrap { background: none; border: 0; }
.sp-pin { width: 100%; height: 100%; display: grid; place-items: center; animation: sp-pin-drop var(--dur-slow) var(--ease-out) both; animation-delay: calc(var(--i, 0) * 45ms); }
.sp-pin__ring { position: relative; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); color: var(--cat); border: 2.5px solid var(--cat); box-shadow: var(--shadow-float); }
.sp-pin--selected .sp-pin__ring { width: 40px; height: 40px; }
.sp-pin--selected .sp-pin__ring::after { content: ''; position: absolute; inset: -7px; border-radius: 50%; border: 2px solid var(--cat); animation: sp-ring 2.2s ease-out infinite; }
.sp-me { display: block; width: 14px; height: 14px; border-radius: 50%; background: #3b82f6; border: 3px solid #fff; animation: sp-pulse 2.4s infinite; }
.sp-radius { stroke: var(--primary); fill: var(--primary); fill-opacity: 0.12; }
```

- [ ] **Step 4: Run tests, build, commit**

Run: `npx vitest run src/features/map && npm run build` — Expected: PASS; build succeeds.
```bash
git add web && git commit -m "feat(map): themed tile config, SVG pins and the persistent MapCanvas"
```

---

### Task 7: Sheet snap logic and the phone Sheet

**Files:**
- Create: `web/src/features/shell/sheetSnap.ts`, `web/src/features/shell/sheetSnap.test.ts`, `web/src/features/shell/Sheet.tsx`, `web/src/features/shell/Sheet.test.tsx`, `web/src/features/shell/shell.css` (sheet part)

**Interfaces:**
- Produces: `type Snap = 'peek'|'half'|'full'`; `SNAP_ORDER`; `snapHeights(vh): { peek: number; half: number; full: number }`; `nearestSnap(visibleHeight, velocityY, heights): Snap`; `<Sheet snap onSnapChange label header? children />`.

- [ ] **Step 1: Write the failing tests**

`web/src/features/shell/sheetSnap.test.ts`:
```ts
import { nearestSnap, snapHeights } from './sheetSnap';

const h = snapHeights(800);

describe('snapHeights', () => {
  it('returns peek 112, half 52% and full 92% of the viewport', () => {
    expect(h).toEqual({ peek: 112, half: 416, full: 736 });
  });
});

describe('nearestSnap', () => {
  it('snaps to the nearest height when released without velocity', () => {
    expect(nearestSnap(416, 0, h)).toBe('half');
    expect(nearestSnap(300, 0, h)).toBe('half');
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
```

`web/src/features/shell/Sheet.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { MotionRoot } from '../../lib/MotionRoot';
import { Sheet } from './Sheet';

function setup(snap: 'peek' | 'half' | 'full', onSnapChange = vi.fn()) {
  render(
    <MotionRoot>
      <Sheet snap={snap} onSnapChange={onSnapChange} label="Sparks" header={<b>4 Sparks near you</b>}>
        <p>list</p>
      </Sheet>
    </MotionRoot>,
  );
  return onSnapChange;
}

describe('Sheet', () => {
  it('is a labelled region exposing its snap state and content', () => {
    setup('half');
    const region = screen.getByRole('region', { name: 'Sparks' });
    expect(region).toHaveAttribute('data-snap', 'half');
    expect(screen.getByText('4 Sparks near you')).toBeInTheDocument();
    expect(screen.getByText('list')).toBeInTheDocument();
  });

  it('handle button cycles peek → half → full → peek and reports expanded state', async () => {
    const onSnap = setup('peek');
    const handle = screen.getByRole('button', { name: /expand list/i });
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(handle);
    expect(onSnap).toHaveBeenLastCalledWith('half');
  });

  it('cycles from half to full and from full back to peek', async () => {
    const a = setup('half');
    await userEvent.click(screen.getByRole('button', { name: /expand list/i }));
    expect(a).toHaveBeenLastCalledWith('full');
  });

  it('labels the handle as collapse when full', async () => {
    const onSnap = setup('full');
    await userEvent.click(screen.getByRole('button', { name: /collapse list/i }));
    expect(onSnap).toHaveBeenLastCalledWith('peek');
  });
});
```
(The second and third tests each render a fresh Sheet; Testing Library cleans up between tests.)

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/features/shell/sheetSnap.test.ts src/features/shell/Sheet.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implement**

`web/src/features/shell/sheetSnap.ts`:
```ts
export type Snap = 'peek' | 'half' | 'full';
export const SNAP_ORDER: Snap[] = ['peek', 'half', 'full'];

export interface SnapHeights {
  peek: number;
  half: number;
  full: number;
}

export function snapHeights(viewportHeight: number): SnapHeights {
  return { peek: 112, half: Math.round(viewportHeight * 0.52), full: Math.round(viewportHeight * 0.92) };
}

/**
 * Chooses the snap point for a sheet released at `visible` px of height.
 * `velocityY` is the pointer velocity in px/s: positive = moving down (sheet shrinking).
 */
export function nearestSnap(visible: number, velocityY: number, heights: SnapHeights): Snap {
  const projected = visible - velocityY * 0.18;
  let best: Snap = 'peek';
  let bestDistance = Infinity;
  for (const s of SNAP_ORDER) {
    const d = Math.abs(heights[s] - projected);
    if (d < bestDistance) {
      best = s;
      bestDistance = d;
    }
  }
  return best;
}
```

`web/src/features/shell/Sheet.tsx`:
```tsx
import { useEffect, type ReactNode } from 'react';
import { animate, m, useDragControls, useMotionValue, type PanInfo } from 'motion/react';
import { SPRING_SHEET } from '../../lib/motion';
import { useViewportHeight } from '../../lib/useViewportHeight';
import { nearestSnap, SNAP_ORDER, snapHeights, type Snap } from './sheetSnap';

export interface SheetProps {
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  label: string;
  header?: ReactNode;
  children: ReactNode;
}

export function Sheet({ snap, onSnapChange, label, header, children }: SheetProps) {
  const viewport = useViewportHeight();
  const heights = snapHeights(viewport);
  const offsetFor = (s: Snap) => heights.full - heights[s];
  const y = useMotionValue(offsetFor(snap));
  const controls = useDragControls();

  useEffect(() => {
    const controlsAnim = animate(y, offsetFor(snap), SPRING_SHEET);
    return () => controlsAnim.stop();
  }, [snap, heights.peek, heights.half, heights.full]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const visible = heights.full - y.get();
    const target = nearestSnap(visible, info.velocity.y, heights);
    if (target === snap) animate(y, offsetFor(target), SPRING_SHEET);
    else onSnapChange(target);
  };

  const cycle = () => onSnapChange(SNAP_ORDER[(SNAP_ORDER.indexOf(snap) + 1) % SNAP_ORDER.length]);

  return (
    <m.section
      className="sp-sheet"
      data-snap={snap}
      aria-label={label}
      style={{ y, height: heights.full }}
      drag="y"
      dragControls={controls}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: offsetFor('peek') }}
      dragElastic={0.06}
      dragMomentum={false}
      onDragEnd={onDragEnd}
    >
      <div className="sp-sheet__grab" onPointerDown={(e) => controls.start(e)}>
        <button
          type="button"
          className="sp-sheet__handle"
          aria-label={snap === 'full' ? 'Collapse list' : 'Expand list'}
          aria-expanded={snap !== 'peek'}
          onClick={cycle}
        >
          <span />
        </button>
        {header}
      </div>
      <div className="sp-sheet__body">{children}</div>
    </m.section>
  );
}
```

`web/src/features/shell/shell.css` (create now; Tasks 8–9 append):
```css
/* ---------- Phone sheet ---------- */
.sp-sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: var(--z-ui);
  display: flex;
  flex-direction: column;
  border-radius: var(--r-lg) var(--r-lg) 0 0;
  background: var(--glass);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid var(--border);
  border-bottom: 0;
  box-shadow: var(--shadow-overlay);
}
.sp-sheet__grab { touch-action: none; padding: 6px 16px 8px; cursor: grab; }
.sp-sheet__handle { display: block; width: 100%; height: 28px; padding: 0; margin: 0; background: none; border: 0; cursor: pointer; }
.sp-sheet__handle span { display: block; width: 36px; height: 4px; border-radius: 9px; background: var(--border); margin: 0 auto; }
.sp-sheet__body { flex: 1; min-height: 0; overflow: hidden; padding: 0 16px calc(84px + env(safe-area-inset-bottom)); }
.sp-sheet[data-snap='full'] .sp-sheet__body { overflow-y: auto; overscroll-behavior: contain; }
```

- [ ] **Step 4: Run tests, build, commit**

Run: `npx vitest run src/features/shell && npm run build` — Expected: PASS.
```bash
git add web && git commit -m "feat(shell): draggable phone bottom sheet with velocity-aware snapping"
```

---

### Task 8: Browse state hook, rows, list, filters, panel

**Files:**
- Modify: `web/src/format.ts` (add `startLabel`), `web/src/format.test.ts`
- Create: `web/src/features/sparks/{useBrowseState.ts,useBrowseState.test.tsx,SparkRow.tsx,SparkRow.test.tsx,SparkList.tsx,SparkList.test.tsx,BrowseFilters.tsx,BrowsePanel.tsx,BrowsePanel.test.tsx,sparks.css}`, `web/src/features/shell/ShellContext.ts`

**Interfaces:**
- Consumes: `api`, `ApiError`, `SparkSummary`, `NEIGHBOURHOODS`, `isInBengaluru`, `formatDistance`, `formatStart`, `Category`, `CATEGORY_ORDER`, `categoryMeta`, design primitives.
- Produces:
  - `startLabel(startsAt, endsAt, now?): { text: string; tone: 'soon'|'live'|'muted' }`.
  - `useBrowseState(): BrowseState` with `{ center: LatLng; areaName: string; pickArea(name): void; userLocation: LatLng|null; locationDenied: boolean; outsideBengaluru: boolean; category: Category|''; setCategory(c: Category|''): void; query: string; setQuery(q: string): void; sparks: SparkSummary[]; visibleSparks: SparkSummary[]; loading: boolean; error: string }`.
  - `ShellContext` provider + `useBrowse(): BrowseState` (throws outside the provider).
  - `<SparkRow spark index selected? />`, `<SparkList />` (reads `useBrowse`), `<BrowseFilters />`, `<BrowsePanel />`.

- [ ] **Step 1: Write the failing tests for `startLabel`**

Append to `web/src/format.test.ts`:
```ts
import { startLabel } from './format';

describe('startLabel', () => {
  const now = new Date('2026-11-10T12:00:00Z');
  const at = (mins: number) => new Date(now.getTime() + mins * 60_000).toISOString();

  it('shows minutes for Sparks starting within the hour', () => {
    expect(startLabel(at(42), at(102), now)).toEqual({ text: 'in 42 min', tone: 'soon' });
  });

  it('shows hours (and leftover minutes) up to three hours out', () => {
    expect(startLabel(at(120), at(180), now)).toEqual({ text: 'in 2 h', tone: 'soon' });
    expect(startLabel(at(135), at(195), now)).toEqual({ text: 'in 2 h 15 min', tone: 'soon' });
  });

  it('shows Live now while running', () => {
    expect(startLabel(at(-10), at(50), now)).toEqual({ text: 'Live now', tone: 'live' });
  });

  it('falls back to the formatted start time further out', () => {
    const r = startLabel(at(60 * 30), at(60 * 31), now);
    expect(r.tone).toBe('muted');
    expect(r.text.length).toBeGreaterThan(3);
  });
});
```

- [ ] **Step 2: Write the failing tests for the hook, row, list and panel**

`web/src/features/sparks/useBrowseState.test.tsx`:
```tsx
import { act, renderHook, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';
import { useBrowseState } from './useBrowseState';

const spark = (id: string, title = id, category = 'study'): SparkSummary => ({
  id, title, category, areaLabel: 'Indiranagar', startsAt: '2026-11-10T12:00:00Z', endsAt: '2026-11-10T13:00:00Z',
  capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.6, distanceM: 100,
});

function deferred() {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function stubGeolocation(impl?: (ok: PositionCallback, err: PositionErrorCallback) => void) {
  Object.defineProperty(navigator, 'geolocation', {
    value: impl ? { getCurrentPosition: impl } : undefined,
    configurable: true,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('useBrowseState', () => {
  it('loads Sparks around the default centre and offers the area picker when location is denied', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json([spark('a')]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation((_ok, err) => err({ code: 1, message: 'denied' } as GeolocationPositionError));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(1));
    expect(result.current.areaName).toBe('MG Road / Cubbon Park');
    expect(result.current.locationDenied).toBe(true);
    expect(String(fetchFn.mock.calls[0][0])).toContain('/api/sparks?lat=12.9716');
  });

  it('ignores a stale default-centre response that arrives after the geolocation response', async () => {
    const first = deferred();
    const second = deferred();
    const fetchFn = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation((ok) => ok({ coords: { latitude: 12.9352, longitude: 77.6245 } } as GeolocationPosition));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
    await act(async () => second.resolve(json([spark('near-me')])));
    await waitFor(() => expect(result.current.sparks.map((s) => s.id)).toEqual(['near-me']));
    await act(async () => first.resolve(json([spark('old-centre')])));
    expect(result.current.sparks.map((s) => s.id)).toEqual(['near-me']);
    expect(result.current.loading).toBe(false);
    expect(result.current.userLocation).toEqual({ lat: 12.9352, lng: 77.6245 });
  });

  it('keeps the default centre and never requests Sparks for a location outside Bengaluru', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json([]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation((ok) => ok({ coords: { latitude: 28.6, longitude: 77.2 } } as GeolocationPosition));
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.outsideBengaluru).toBe(true));
    expect(result.current.userLocation).toBeNull();
    for (const call of fetchFn.mock.calls) expect(String(call[0])).not.toContain('lat=28.6');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('uses only the latest category response when categories change quickly', async () => {
    const initial = deferred();
    const study = deferred();
    const gaming = deferred();
    const fetchFn = vi.fn().mockReturnValueOnce(initial.promise).mockReturnValueOnce(study.promise).mockReturnValueOnce(gaming.promise);
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation();
    const { result } = renderHook(() => useBrowseState());
    await act(async () => initial.resolve(json([])));
    act(() => result.current.setCategory('study'));
    act(() => result.current.setCategory('gaming'));
    await act(async () => gaming.resolve(json([spark('g', 'Chess', 'gaming')])));
    await act(async () => study.resolve(json([spark('s', 'Study jam')])));
    expect(result.current.sparks.map((s) => s.id)).toEqual(['g']);
    expect(String(fetchFn.mock.calls[2][0])).toContain('category=gaming');
  });

  it('moves the centre when an area is picked', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json([]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation();
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    act(() => result.current.pickArea('Indiranagar'));
    expect(result.current.areaName).toBe('Indiranagar');
    await waitFor(() => expect(String(fetchFn.mock.calls[1][0])).toContain('lat=12.9784'));
  });

  it('surfaces load errors and filters visible Sparks by the search query', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json([spark('a', 'Morning yoga', 'fitness'), spark('b', 'DSA jam', 'cowork')]));
    vi.stubGlobal('fetch', fetchFn);
    stubGeolocation();
    const { result } = renderHook(() => useBrowseState());
    await waitFor(() => expect(result.current.sparks).toHaveLength(2));
    act(() => result.current.setQuery('yoga'));
    expect(result.current.visibleSparks.map((s) => s.id)).toEqual(['a']);
    act(() => result.current.setQuery('co-work'));
    expect(result.current.visibleSparks.map((s) => s.id)).toEqual(['b']);
    act(() => result.current.setQuery('indira'));
    expect(result.current.visibleSparks).toHaveLength(2);

    fetchFn.mockResolvedValueOnce(json({ code: 'internal', message: 'Boom' }, 500));
    act(() => result.current.setCategory('study'));
    await waitFor(() => expect(result.current.error).toBe('Boom'));
  });
});
```

`web/src/features/sparks/SparkRow.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SparkSummary } from '../../format';
import { SparkRow } from './SparkRow';

const base: SparkSummary = {
  id: 's1', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park',
  startsAt: new Date(Date.now() + 42 * 60_000).toISOString(), endsAt: new Date(Date.now() + 102 * 60_000).toISOString(),
  capacity: 6, joinMode: 'approval', joinedCount: 3, lat: 12.97, lng: 77.59, distanceM: 1200,
};

describe('SparkRow', () => {
  it('shows the key facts and links to the detail page', () => {
    render(<MemoryRouter><ul><SparkRow spark={base} index={0} /></ul></MemoryRouter>);
    const link = screen.getByRole('link', { name: /Morning yoga/ });
    expect(link).toHaveAttribute('href', '/sparks/s1');
    expect(screen.getByText('Cubbon Park · 1.2 km')).toBeInTheDocument();
    expect(screen.getByText(/in 4\d min|in 41 min|in 42 min/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3 of 6 joined' })).toBeInTheDocument();
    expect(screen.getByText('Host approval')).toBeInTheDocument();
  });

  it('marks the selected row and shows Full for a full Spark', () => {
    render(<MemoryRouter><ul><SparkRow spark={{ ...base, joinedCount: 6, joinMode: 'instant' }} index={2} selected /></ul></MemoryRouter>);
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Full')).toBeInTheDocument();
    expect(screen.queryByText('Host approval')).not.toBeInTheDocument();
  });

  it('staggers entrance by row index', () => {
    const { container } = render(<MemoryRouter><ul><SparkRow spark={base} index={3} /></ul></MemoryRouter>);
    expect((container.querySelector('li') as HTMLElement).style.getPropertyValue('--i')).toBe('3');
  });
});
```

`web/src/features/sparks/BrowsePanel.test.tsx` (covers SparkList + filters through the panel):
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import type { SparkSummary } from '../../format';
import { setViewport } from '../../test/matchMedia';
import { ShellContext } from '../shell/ShellContext';
import type { BrowseState } from './useBrowseState';
import { BrowsePanel } from './BrowsePanel';

const spark = (id: string, title: string): SparkSummary => ({
  id, title, category: 'study', areaLabel: 'Indiranagar', startsAt: new Date(Date.now() + 3_600_000).toISOString(),
  endsAt: new Date(Date.now() + 7_200_000).toISOString(), capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.6, distanceM: 500,
});

function state(over: Partial<BrowseState> = {}): BrowseState {
  return {
    center: { lat: 12.97, lng: 77.59 }, areaName: 'MG Road / Cubbon Park', pickArea: vi.fn(), userLocation: null,
    locationDenied: false, outsideBengaluru: false, category: '', setCategory: vi.fn(), query: '', setQuery: vi.fn(),
    sparks: [], visibleSparks: [], loading: false, error: '', ...over,
  };
}

function renderPanel(s: BrowseState) {
  return render(
    <MemoryRouter>
      <ShellContext.Provider value={s}>
        <BrowsePanel />
      </ShellContext.Provider>
    </MemoryRouter>,
  );
}

afterEach(() => setViewport({ width: 1280 }));

describe('BrowsePanel (desktop)', () => {
  it('lists Sparks and shows the heading', () => {
    renderPanel(state({ sparks: [spark('a', 'Morning yoga')], visibleSparks: [spark('a', 'Morning yoga')] }));
    expect(screen.getByRole('heading', { name: 'Sparks near you' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toBeInTheDocument();
  });

  it('shows skeleton rows while loading the first time, an empty state otherwise, and errors', () => {
    const { container, rerender } = renderPanel(state({ loading: true }));
    expect(container.querySelectorAll('.sp-skel').length).toBeGreaterThan(0);
    rerender(
      <MemoryRouter><ShellContext.Provider value={state()}><BrowsePanel /></ShellContext.Provider></MemoryRouter>,
    );
    expect(screen.getByText('No Sparks nearby yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create Spark/ })).toHaveAttribute('href', '/create');
    rerender(
      <MemoryRouter><ShellContext.Provider value={state({ error: 'Network error. Check your connection and try again.' })}><BrowsePanel /></ShellContext.Provider></MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Network error');
  });

  it('filters by category chips and reports the search query', async () => {
    const s = state();
    renderPanel(s);
    await userEvent.click(screen.getByRole('button', { name: 'Study' }));
    expect(s.setCategory).toHaveBeenCalledWith('study');
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(s.setCategory).toHaveBeenCalledWith('');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search Sparks' }), 'y');
    expect(s.setQuery).toHaveBeenCalledWith('y');
  });

  it('has a controlled area picker and an outside-Bengaluru note', async () => {
    const s = state({ areaName: 'MG Road / Cubbon Park', outsideBengaluru: true });
    renderPanel(s);
    const select = screen.getByRole('combobox', { name: 'Area' });
    expect(select).toHaveValue('MG Road / Cubbon Park');
    await userEvent.selectOptions(select, 'Indiranagar');
    expect(s.pickArea).toHaveBeenCalledWith('Indiranagar');
    expect(screen.getByText(/outside Bengaluru/i)).toBeInTheDocument();
  });
});

describe('BrowsePanel (phone)', () => {
  it('leaves filters to the floating top bar and only renders the list', () => {
    setViewport({ width: 390 });
    renderPanel(state({ sparks: [spark('a', 'Morning yoga')], visibleSparks: [spark('a', 'Morning yoga')] }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning yoga/ })).toBeInTheDocument();
    expect(screen.getByText('1 Spark near you')).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `npx vitest run src/format.test.ts src/features/sparks` — Expected: FAIL (modules and `startLabel` missing).

- [ ] **Step 4: Implement `startLabel`, the hook, context and components**

Append to `web/src/format.ts`:
```ts
export type StartTone = 'soon' | 'live' | 'muted';

export function startLabel(startsAt: string, endsAt: string, now = new Date()): { text: string; tone: StartTone } {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  const n = now.getTime();
  if (n >= start && n < end) return { text: 'Live now', tone: 'live' };
  const mins = Math.round((start - n) / 60_000);
  if (mins > 0 && mins < 60) return { text: `in ${mins} min`, tone: 'soon' };
  if (mins >= 60 && mins < 180) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return { text: r ? `in ${h} h ${r} min` : `in ${h} h`, tone: 'soon' };
  }
  return { text: formatStart(startsAt, now), tone: 'muted' };
}
```

`web/src/features/sparks/useBrowseState.ts`:
```ts
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { isInBengaluru, NEIGHBOURHOODS, type SparkSummary } from '../../format';
import { categoryMeta, type Category } from '../../lib/categories';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface BrowseState {
  center: LatLng;
  areaName: string;
  pickArea: (name: string) => void;
  userLocation: LatLng | null;
  locationDenied: boolean;
  outsideBengaluru: boolean;
  category: Category | '';
  setCategory: (c: Category | '') => void;
  query: string;
  setQuery: (q: string) => void;
  sparks: SparkSummary[];
  visibleSparks: SparkSummary[];
  loading: boolean;
  error: string;
}

const DEFAULT_AREA = NEIGHBOURHOODS[NEIGHBOURHOODS.length - 1];

export function useBrowseState(): BrowseState {
  const [center, setCenter] = useState<LatLng>({ lat: DEFAULT_AREA.lat, lng: DEFAULT_AREA.lng });
  const [areaName, setAreaName] = useState(DEFAULT_AREA.name);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [outsideBengaluru, setOutsideBengaluru] = useState(false);
  const [category, setCategory] = useState<Category | ''>('');
  const [query, setQuery] = useState('');
  const [sparks, setSparks] = useState<SparkSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!('geolocation' in navigator) || !navigator.geolocation) {
      setLocationDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude, longitude } = p.coords;
        if (isInBengaluru(latitude, longitude)) {
          setUserLocation({ lat: latitude, lng: longitude });
          setCenter({ lat: latitude, lng: longitude });
        } else {
          setOutsideBengaluru(true);
        }
      },
      () => setLocationDenied(true),
      { timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const q = new URLSearchParams({ lat: String(center.lat), lng: String(center.lng), radiusM: '8000' });
    if (category) q.set('category', category);
    api<SparkSummary[]>(`/sparks?${q}`)
      .then((r) => {
        if (cancelled) return;
        setSparks(r);
        setError('');
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load Sparks');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [center, category]);

  const pickArea = useCallback((name: string) => {
    const n = NEIGHBOURHOODS.find((x) => x.name === name);
    if (!n) return;
    setAreaName(n.name);
    setCenter({ lat: n.lat, lng: n.lng });
  }, []);

  const visibleSparks = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return sparks;
    return sparks.filter((s) =>
      [s.title, s.areaLabel, categoryMeta(s.category).label].some((f) => f.toLowerCase().includes(term)),
    );
  }, [sparks, query]);

  return {
    center, areaName, pickArea, userLocation, locationDenied, outsideBengaluru,
    category, setCategory, query, setQuery, sparks, visibleSparks, loading, error,
  };
}
```

`web/src/features/shell/ShellContext.ts`:
```ts
import { createContext, useContext } from 'react';
import type { BrowseState } from '../sparks/useBrowseState';

export const ShellContext = createContext<BrowseState | null>(null);

export function useBrowse(): BrowseState {
  const v = useContext(ShellContext);
  if (!v) throw new Error('useBrowse must be used inside AppShell');
  return v;
}
```

`web/src/features/sparks/SparkRow.tsx`:
```tsx
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Badge, CapacityBar, Icon } from '../../design';
import { formatDistance, startLabel, type SparkSummary } from '../../format';
import { categoryMeta } from '../../lib/categories';

export function SparkRow({ spark, index, selected = false }: { spark: SparkSummary; index: number; selected?: boolean }) {
  const meta = categoryMeta(spark.category);
  const when = startLabel(spark.startsAt, spark.endsAt);
  const full = spark.joinedCount >= spark.capacity;
  return (
    <li className="sp-row" style={{ '--i': index, '--cat': `var(${meta.cssVar})` } as CSSProperties}>
      <Link to={`/sparks/${spark.id}`} className="sp-row__link" aria-current={selected ? 'true' : undefined}>
        <span className="sp-row__icon">
          <Icon name={meta.icon} size={20} />
        </span>
        <span className="sp-row__main">
          <strong>{spark.title}</strong>
          <span className="sp-row__meta">{`${spark.areaLabel} · ${formatDistance(spark.distanceM)}`}</span>
          {spark.joinMode === 'approval' && !full && <span className="sp-row__meta">Host approval</span>}
        </span>
        <span className="sp-row__side">
          {when.tone === 'muted' ? (
            <span className="sp-row__time">{when.text}</span>
          ) : (
            <Badge tone={when.tone === 'live' ? 'ok' : 'soon'}>{when.text}</Badge>
          )}
          {full ? <Badge tone="muted">Full</Badge> : <CapacityBar joined={spark.joinedCount} capacity={spark.capacity} compact showLabel={false} />}
        </span>
      </Link>
    </li>
  );
}
```
(The CapacityBar's `role="img"` label provides the "3 of 6 joined" text the row test queries.)

`web/src/features/sparks/SparkList.tsx`:
```tsx
import { useMatch } from 'react-router-dom';
import { Icon, LinkButton, Skeleton } from '../../design';
import { useBrowse } from '../shell/ShellContext';
import { SparkRow } from './SparkRow';

export function SparkList() {
  const { visibleSparks, sparks, loading, error } = useBrowse();
  const selectedId = useMatch('/sparks/:id')?.params.id;

  if (error) {
    return (
      <p className="sp-state sp-state--error" role="alert">
        {error}
      </p>
    );
  }
  if (loading && sparks.length === 0) {
    return (
      <div className="sp-skeletons">
        {[0, 1, 2, 3].map((i) => (
          <div className="sp-skeletons__row" key={i}>
            <Skeleton width={40} height={40} radius={12} />
            <div style={{ flex: 1, display: 'grid', gap: 8 }}>
              <Skeleton width="60%" height={14} />
              <Skeleton width="40%" height={12} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (visibleSparks.length === 0) {
    return (
      <div className="sp-state">
        <Icon name="compass" size={28} />
        <strong>No Sparks nearby yet</strong>
        <span>Be the first to start one.</span>
        <LinkButton to="/create" icon="plus" size="sm">
          Create Spark
        </LinkButton>
      </div>
    );
  }
  return (
    <ul className="sp-list">
      {visibleSparks.slice(0, 100).map((s, i) => (
        <SparkRow key={s.id} spark={s} index={i} selected={s.id === selectedId} />
      ))}
    </ul>
  );
}
```

`web/src/features/sparks/BrowseFilters.tsx`:
```tsx
import { Chip, Icon } from '../../design';
import { NEIGHBOURHOODS } from '../../format';
import { CATEGORY_META, CATEGORY_ORDER } from '../../lib/categories';
import { useBrowse } from '../shell/ShellContext';

export function BrowseFilters({ floating = false }: { floating?: boolean }) {
  const b = useBrowse();
  return (
    <div className={`sp-filters${floating ? ' sp-filters--floating' : ''}`}>
      <div className="sp-search">
        <Icon name="search" size={18} />
        <input
          type="search"
          role="searchbox"
          aria-label="Search Sparks"
          placeholder="Search Sparks, areas…"
          value={b.query}
          onChange={(e) => b.setQuery(e.target.value)}
        />
      </div>
      <div className="sp-chips" role="group" aria-label="Category">
        <Chip selected={b.category === ''} onClick={() => b.setCategory('')}>
          All
        </Chip>
        {CATEGORY_ORDER.map((c) => (
          <Chip key={c} icon={CATEGORY_META[c].icon} selected={b.category === c} onClick={() => b.setCategory(c)}>
            {CATEGORY_META[c].label}
          </Chip>
        ))}
      </div>
      {(b.locationDenied || b.outsideBengaluru) && (
        <div className="sp-area">
          {b.outsideBengaluru && (
            <p className="sp-note">You seem to be outside Bengaluru. Spark is live in Bengaluru only, so pick an area to explore.</p>
          )}
          {!b.outsideBengaluru && <p className="sp-note">Location is off. Pick your area.</p>}
          <select className="sp-area__select" aria-label="Area" value={b.areaName} onChange={(e) => b.pickArea(e.target.value)}>
            {NEIGHBOURHOODS.map((n) => (
              <option key={n.name} value={n.name}>
                {n.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
```
(The select is also needed when location is granted but the user wants another area; keep it simple: the area control is shown only in the two cases above, as before.)

`web/src/features/sparks/BrowsePanel.tsx`:
```tsx
import { Icon } from '../../design';
import { useBreakpoint } from '../../lib/media';
import { useBrowse } from '../shell/ShellContext';
import { BrowseFilters } from './BrowseFilters';
import { SparkList } from './SparkList';
import './sparks.css';

export function BrowsePanel() {
  const bp = useBreakpoint();
  const { visibleSparks, loading } = useBrowse();
  const count = visibleSparks.length;

  if (bp === 'phone') {
    return (
      <div className="sp-browse">
        <h1 className="sp-sr-only">Sparks near you</h1>
        <p className="sp-browse__count">{loading && count === 0 ? 'Finding Sparks…' : `${count} Spark${count === 1 ? '' : 's'} near you`}</p>
        <SparkList />
      </div>
    );
  }
  return (
    <div className="sp-browse">
      <header className="sp-browse__head">
        <span className="sp-logo" aria-hidden="true">
          <Icon name="bolt" size={18} strokeWidth={2} />
        </span>
        <h1>Sparks near you</h1>
        <span className="sp-browse__count">{count}</span>
      </header>
      <BrowseFilters />
      <SparkList />
    </div>
  );
}
```
The phone count text for 1 Spark must read `1 Spark near you` (matches the test).

`web/src/features/sparks/sparks.css`:
```css
.sp-browse { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.sp-browse__head { display: flex; align-items: center; gap: 10px; }
.sp-browse__head h1 { margin: 0; font-size: 20px; font-weight: 800; flex: 1; }
.sp-browse__count { margin: 0; color: var(--muted); font-weight: 700; font-size: 13px; }
.sp-logo { display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 11px; background: var(--primary-fill); color: var(--on-primary); box-shadow: 0 8px 20px color-mix(in srgb, var(--primary) 40%, transparent); }

.sp-filters { display: grid; gap: 10px; }
.sp-filters--floating { position: absolute; top: 12px; left: 12px; right: 12px; z-index: var(--z-ui); }
.sp-search { display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 44px; border-radius: var(--r-pill); background: var(--glass); border: 1px solid var(--border); color: var(--muted); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: var(--shadow-float); }
.sp-search input { flex: 1; min-width: 0; border: 0; background: transparent; outline: none; margin: 0; padding: 0; width: auto; color: var(--text); }
.sp-chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.sp-chips::-webkit-scrollbar { display: none; }
.sp-filters--floating .sp-chip:not(.sp-chip--on) { background: var(--glass); backdrop-filter: blur(14px); }
.sp-area { display: grid; gap: 8px; }
.sp-note { margin: 0; color: var(--muted); font-size: 13px; }
.sp-area__select { width: 100%; min-height: 44px; margin: 0; padding: 0 12px; border-radius: var(--r-md); border: 1px solid var(--border); background: var(--surface-2); }

.sp-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; overflow-y: auto; min-height: 0; }
.sp-row { animation: sp-rise var(--dur-slow) var(--ease-out) both; animation-delay: calc(min(var(--i, 0), 7) * 45ms); }
.sp-row__link { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: var(--r-md); color: inherit; text-decoration: none; transition: background-color var(--dur-base) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
.sp-row__link:hover { background: var(--surface-2); }
.sp-row__link:active { transform: scale(0.99); }
.sp-row__link[aria-current='true'] { background: var(--accent-soft); }
.sp-row__icon { flex: none; width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; color: var(--cat); background: color-mix(in srgb, var(--cat) 16%, var(--surface)); }
.sp-row__main { flex: 1; min-width: 0; display: grid; gap: 1px; }
.sp-row__main strong { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-row__meta { color: var(--muted); font-size: 12px; }
.sp-row__side { display: grid; justify-items: end; gap: 6px; }
.sp-row__time { color: var(--muted); font-size: 12px; font-weight: 600; }

.sp-skeletons { display: grid; gap: 12px; }
.sp-skeletons__row { display: flex; gap: 12px; align-items: center; padding: 10px; }
.sp-state { display: grid; justify-items: center; gap: 6px; text-align: center; padding: 28px 12px; color: var(--muted); }
.sp-state strong { color: var(--text); font-size: 15px; }
.sp-state--error { color: var(--danger); }
```

- [ ] **Step 5: Run tests, build, commit**

Run: `npx vitest run src/format.test.ts src/features/sparks && npm run build` — Expected: PASS; build succeeds.
```bash
git add web && git commit -m "feat(browse): browse state hook, rows, list, filters and panel"
```

---

### Task 9: Unread hook, SidePanel, TopActions, TabBar, LegacyPanel, AppShell

**Files:**
- Create: `web/src/features/shell/{useUnreadCount.ts,useUnreadCount.test.tsx,SidePanel.tsx,TopActions.tsx,TabBar.tsx,LegacyPanel.tsx,AppShell.tsx,AppShell.test.tsx}`; append to `web/src/features/shell/shell.css`

**Interfaces:**
- Consumes: `MapCanvas`, `Sheet`, `useBrowseState`, `ShellContext`, `useBreakpoint`, `LinkButton`, `Icon`, `BrowseFilters`.
- Produces: `useUnreadCount(): number` (refetches `/api/notifications` on every route change, ignores stale results, swallows errors); `<SidePanel label>`; `<TopActions />` (bell link `Inbox` with badge + `Create Spark` link; desktop/tablet); `<TabBar />` (phone: Explore, Create, Inbox links); `<LegacyPanel>` (scrollable light surface for the not-yet-redesigned pages with a back-to-map link); `<AppShell />` (layout route).

- [ ] **Step 1: Write the failing tests**

`web/src/features/shell/useUnreadCount.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { vi } from 'vitest';
import { useUnreadCount } from './useUnreadCount';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function Probe() {
  const n = useUnreadCount();
  const go = useNavigate();
  return <button onClick={() => go('/inbox')}>unread {n}</button>;
}

afterEach(() => vi.unstubAllGlobals());

describe('useUnreadCount', () => {
  it('fetches on mount and refetches whenever the route changes', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ items: [], unread: 3 })).mockResolvedValueOnce(json({ items: [], unread: 0 }));
    vi.stubGlobal('fetch', fetchFn);
    render(<MemoryRouter><Probe /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'unread 3' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('button', { name: 'unread 0' })).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('keeps 0 when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    render(<MemoryRouter><Probe /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'unread 0' })).toBeInTheDocument());
  });
});
```

`web/src/features/shell/AppShell.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { MotionRoot } from '../../lib/MotionRoot';
import { setViewport } from '../../test/matchMedia';

vi.mock('../map/MapCanvas', () => ({
  MapCanvas: (p: { sparks: { id: string }[]; selectedId?: string | null; onSelect: (id: string) => void }) => (
    <div data-testid="map" data-selected={p.selectedId ?? ''}>
      {p.sparks.map((s) => (
        <button key={s.id} onClick={() => p.onSelect(s.id)}>{`pin ${s.id}`}</button>
      ))}
    </div>
  ),
}));

import { AppShell } from './AppShell';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const spark = { id: 'a', title: 'Morning yoga', category: 'fitness', areaLabel: 'Cubbon Park', startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(), capacity: 6, joinMode: 'instant', joinedCount: 1, lat: 12.97, lng: 77.59, distanceM: 400 };

function renderShell(path = '/') {
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.includes('/notifications') ? json({ items: [], unread: 2 }) : json([spark]))));
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
  return render(
    <MotionRoot>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<p>browse outlet</p>} />
            <Route path="create" element={<p>create outlet</p>} />
            <Route path="sparks/:id" element={<p>detail outlet</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </MotionRoot>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setViewport({ width: 1280 });
});

describe('AppShell', () => {
  it('desktop: persistent map, side panel with the outlet, top actions', async () => {
    renderShell('/');
    expect(screen.getByTestId('map')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Sparks' })).toHaveTextContent('browse outlet');
    expect(screen.getByRole('link', { name: /Create Spark/ })).toHaveAttribute('href', '/create');
    expect(await screen.findByRole('link', { name: /Inbox/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sparks' })).not.toBeInTheDocument();
  });

  it('phone: bottom sheet with the outlet, floating filters and a tab bar', () => {
    setViewport({ width: 390 });
    renderShell('/');
    const sheet = screen.getByRole('region', { name: 'Sparks' });
    expect(sheet).toHaveAttribute('data-snap', 'half');
    expect(sheet).toHaveTextContent('browse outlet');
    expect(screen.getByRole('searchbox', { name: 'Search Sparks' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Main' });
    expect(tabs).toHaveTextContent('Explore');
    expect(tabs).toHaveTextContent('Create');
    expect(tabs).toHaveTextContent('Inbox');
  });

  it('phone: non-browse routes open the sheet fully and hide the floating filters', () => {
    setViewport({ width: 390 });
    renderShell('/create');
    expect(screen.getByRole('region', { name: 'Sparks' })).toHaveAttribute('data-snap', 'full');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('selecting a map pin navigates to the Spark and marks it selected', async () => {
    renderShell('/');
    await userEvent.click(await screen.findByRole('button', { name: 'pin a' }));
    await waitFor(() => expect(screen.getByRole('complementary', { name: 'Sparks' })).toHaveTextContent('detail outlet'));
    expect(screen.getByTestId('map')).toHaveAttribute('data-selected', 'a');
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run src/features/shell` — Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`web/src/features/shell/useUnreadCount.ts`:
```ts
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../api';

export function useUnreadCount(): number {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api<{ unread: number }>('/notifications')
      .then((r) => {
        if (!cancelled) setUnread(r.unread);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);
  return unread;
}
```

`web/src/features/shell/SidePanel.tsx`:
```tsx
import type { ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING_PANEL } from '../../lib/motion';

export function SidePanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <m.aside
      className="sp-panel"
      aria-label={label}
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SPRING_PANEL}
    >
      <div className="sp-panel__scroll">{children}</div>
    </m.aside>
  );
}
```

`web/src/features/shell/TopActions.tsx`:
```tsx
import { Link } from 'react-router-dom';
import { Icon, LinkButton } from '../../design';
import { useUnreadCount } from './useUnreadCount';

export function TopActions() {
  const unread = useUnreadCount();
  return (
    <div className="sp-top">
      <Link to="/inbox" className="sp-top__bell" aria-label={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="sp-top__badge">{unread}</span>}
      </Link>
      <LinkButton to="/create" icon="plus" size="sm">
        Create Spark
      </LinkButton>
    </div>
  );
}
```

`web/src/features/shell/TabBar.tsx`:
```tsx
import { NavLink } from 'react-router-dom';
import { Icon } from '../../design';
import { useUnreadCount } from './useUnreadCount';

export function TabBar() {
  const unread = useUnreadCount();
  const cls = ({ isActive }: { isActive: boolean }) => `sp-tab${isActive ? ' sp-tab--active' : ''}`;
  return (
    <nav className="sp-tabbar" aria-label="Main">
      <NavLink to="/" end className={cls}>
        <Icon name="compass" size={22} />
        <span>Explore</span>
      </NavLink>
      <NavLink to="/create" className={cls}>
        <span className="sp-tab__plus">
          <Icon name="plus" size={22} strokeWidth={2.2} />
        </span>
        <span>Create</span>
      </NavLink>
      <NavLink to="/inbox" className={cls}>
        <span className="sp-tab__icon">
          <Icon name="bell" size={22} />
          {unread > 0 && <span className="sp-top__badge">{unread}</span>}
        </span>
        <span>Inbox</span>
      </NavLink>
    </nav>
  );
}
```
(TabBar and TopActions each call `useUnreadCount`; only one is mounted at a time depending on the breakpoint.)

`web/src/features/shell/LegacyPanel.tsx`:
```tsx
import type { ReactNode } from 'react';
import { Icon, LinkButton } from '../../design';

/** Hosts a not-yet-redesigned page (plan 2 replaces these) on a readable light surface. */
export function LegacyPanel({ children }: { children: ReactNode }) {
  return (
    <div className="sp-legacy">
      <LinkButton to="/" variant="ghost" size="sm">
        <Icon name="chevron-left" size={16} />
        Back to Sparks
      </LinkButton>
      {children}
    </div>
  );
}
```
Style `.sp-legacy` so legacy pages stay readable in dark mode.

`web/src/features/shell/AppShell.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useBreakpoint } from '../../lib/media';
import { MapCanvas } from '../map/MapCanvas';
import { BrowseFilters } from '../sparks/BrowseFilters';
import { useBrowseState } from '../sparks/useBrowseState';
import { ShellContext } from './ShellContext';
import { Sheet } from './Sheet';
import { SidePanel } from './SidePanel';
import type { Snap } from './sheetSnap';
import { TabBar } from './TabBar';
import { TopActions } from './TopActions';
import './shell.css';

export function AppShell() {
  const bp = useBreakpoint();
  const browse = useBrowseState();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const selectedId = useMatch('/sparks/:id')?.params.id ?? null;
  const isBrowse = pathname === '/';
  const [snap, setSnap] = useState<Snap>('half');

  useEffect(() => {
    setSnap(isBrowse ? 'half' : 'full');
  }, [isBrowse]);

  return (
    <ShellContext.Provider value={browse}>
      <div className="sp-shell" data-bp={bp}>
        <MapCanvas
          sparks={browse.visibleSparks}
          selectedId={selectedId}
          center={browse.center}
          userLocation={browse.userLocation}
          onSelect={(id) => navigate(`/sparks/${id}`)}
        />
        {bp === 'phone' ? (
          <>
            {isBrowse && <BrowseFilters floating />}
            <Sheet snap={snap} onSnapChange={setSnap} label="Sparks">
              <Outlet />
            </Sheet>
            <TabBar />
          </>
        ) : (
          <>
            <TopActions />
            <SidePanel label="Sparks">
              <Outlet />
            </SidePanel>
          </>
        )}
      </div>
    </ShellContext.Provider>
  );
}
```

Append to `web/src/features/shell/shell.css`:
```css
/* ---------- Shell ---------- */
.sp-shell { position: fixed; inset: 0; overflow: hidden; background: var(--bg); }
.sp-shell .leaflet-top.leaflet-right { top: 68px; }
.sp-shell[data-bp='phone'] .leaflet-top.leaflet-right { top: 112px; }

.sp-panel { position: absolute; top: 12px; left: 12px; bottom: 12px; width: 400px; z-index: var(--z-ui); border-radius: var(--r-lg); background: var(--glass); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border: 1px solid var(--border); box-shadow: var(--shadow-float); overflow: hidden; display: flex; flex-direction: column; }
.sp-shell[data-bp='tablet'] .sp-panel { width: 340px; }
.sp-panel__scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.sp-panel__scroll > .sp-browse { flex: 1; }

.sp-top { position: absolute; top: 12px; right: 12px; z-index: var(--z-ui); display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px; border-radius: var(--r-pill); background: var(--glass); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border: 1px solid var(--border); box-shadow: var(--shadow-float); }
.sp-top__bell { position: relative; display: grid; place-items: center; width: 36px; height: 36px; color: var(--text); border-radius: 50%; }
.sp-top__badge { position: absolute; top: -2px; right: -4px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: var(--primary-fill); color: var(--on-primary); font-size: 11px; font-weight: 800; display: grid; place-items: center; }

.sp-tabbar { position: fixed; z-index: calc(var(--z-ui) + 1); left: 16px; right: 16px; bottom: calc(10px + env(safe-area-inset-bottom)); display: flex; justify-content: space-around; align-items: center; padding: 6px 8px; border-radius: var(--r-pill); background: var(--glass); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border: 1px solid var(--border); box-shadow: var(--shadow-float); }
.sp-tab { display: grid; justify-items: center; gap: 2px; min-width: 64px; min-height: 44px; padding: 4px 8px; color: var(--muted); text-decoration: none; font-size: 11px; font-weight: 700; }
.sp-tab--active { color: var(--primary); }
.sp-tab__icon { position: relative; display: grid; }
.sp-tab__plus { display: grid; place-items: center; width: 40px; height: 40px; margin-top: -14px; border-radius: 50%; background: var(--primary-fill); color: var(--on-primary); box-shadow: 0 8px 20px color-mix(in srgb, var(--primary) 45%, transparent); }

.sp-legacy { background: #fffdfa; color: #1a1715; border-radius: var(--r-md); padding: 8px 4px; color-scheme: light; }
```

- [ ] **Step 4: Run tests, build, commit**

Run: `npx vitest run src/features/shell && npm run build` — Expected: PASS; build succeeds.
```bash
git add web && git commit -m "feat(shell): AppShell with side panel, phone sheet, top actions, tab bar and legacy host"
```

---

### Task 10: Wire the routes, retire the old Browse components

**Files:**
- Modify: `web/src/App.tsx`
- Delete: `web/src/components/Layout.tsx`, `web/src/components/Layout.test.tsx`, `web/src/components/SparkCard.tsx`, `web/src/components/SparkCard.test.tsx`, `web/src/components/SparkMap.tsx`, `web/src/pages/Browse.tsx`, `web/src/pages/Browse.test.tsx`
- Test: `web/src/App.test.tsx`

**Interfaces:**
- Consumes: `AppShell`, `BrowsePanel`, `LegacyPanel`, `RequireAuth`, `Login`, `CreateSpark`, `SparkDetail`, `Inbox`, `AdminReports`.
- Produces: the new route tree: `/login` (legacy page, outside the shell); inside `<RequireAuth><AppShell/></RequireAuth>`: index → `BrowsePanel`, `create`, `sparks/:id`, `inbox`, `admin` → legacy pages in `LegacyPanel`; `*` → not-found text.

- [ ] **Step 1: Update `App.test.tsx` first (failing)**

Replace `web/src/App.test.tsx` with:
```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from './App';

vi.mock('./features/map/MapCanvas', () => ({ MapCanvas: () => <div data-testid="map" /> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('AppRoutes', () => {
  it('shows the sign-in page at /login', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ code: 'unauthenticated', message: 'Sign in required' }, 401)));
    render(<MemoryRouter initialEntries={['/login']}><AppRoutes /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('shows a not-found message for unknown routes', () => {
    render(<MemoryRouter initialEntries={['/nope']}><AppRoutes /></MemoryRouter>);
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
  });
});
```
(These routes render without an `AuthProvider`, as before; `RequireAuth` is only used for the protected shell routes, which the `AppShell` and e2e tests cover.)

- [ ] **Step 2: Run to verify the existing behaviour is intact**

Run: `npx vitest run src/App.test.tsx` — Expected: PASS (the old App still satisfies these two tests). This guards against regressions in the next step.

- [ ] **Step 3: Rewrite `App.tsx`**

`web/src/App.tsx`:
```tsx
import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { AppShell } from './features/shell/AppShell';
import { LegacyPanel } from './features/shell/LegacyPanel';
import { BrowsePanel } from './features/sparks/BrowsePanel';
import { AdminReports } from './pages/AdminReports';
import { CreateSpark } from './pages/CreateSpark';
import { Inbox } from './pages/Inbox';
import { Login } from './pages/Login';
import { SparkDetail } from './pages/SparkDetail';

const legacy = (el: JSX.Element) => <LegacyPanel>{el}</LegacyPanel>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<BrowsePanel />} />
        <Route path="create" element={legacy(<CreateSpark />)} />
        <Route path="sparks/:id" element={legacy(<SparkDetail />)} />
        <Route path="inbox" element={legacy(<Inbox />)} />
        <Route path="admin" element={legacy(<AdminReports />)} />
      </Route>
      <Route path="*" element={<p className="page">Page not found</p>} />
    </Routes>
  );
}
```

- [ ] **Step 4: Remove the replaced components and their tests**

Run: `git rm web/src/components/Layout.tsx web/src/components/Layout.test.tsx web/src/components/SparkCard.tsx web/src/components/SparkCard.test.tsx web/src/components/SparkMap.tsx web/src/pages/Browse.tsx web/src/pages/Browse.test.tsx`
Then `grep -rn "components/Layout\|components/SparkCard\|components/SparkMap\|pages/Browse" web/src` — Expected: no matches.
Their behaviours are covered by `useUnreadCount.test.tsx` (unread refetch), `useBrowseState.test.tsx` (stale guard, outside Bengaluru, area picker, category race), `BrowsePanel.test.tsx` and `SparkRow.test.tsx` (card contents, empty/loading/error). Confirm in your report that each old test intent maps to one of these.

- [ ] **Step 5: Run everything**

Run: `npx vitest run && npm run build && npm run size` — Expected: all tests pass; build succeeds; the size report prints (compare with the Task 1 baseline and note the delta).

- [ ] **Step 6: Commit**

```bash
git add -A web && git commit -m "feat(shell): route everything through AppShell and retire the old Browse components"
```

---

### Task 11: End-to-end updates and the visual smoke test

**Files:**
- Create: `web/e2e/helpers.ts`, `web/e2e/visual-smoke.spec.ts`
- Modify: `web/e2e/happy-path.spec.ts`, `web/playwright.config.ts`

**Interfaces:**
- Consumes: the running API (dev OTP endpoint) and the Vite dev server (both started by the existing `webServer` config).
- Produces: `signIn(browser, digits, name, options?)` helper; `happy-path` run on a `desktop` (1440×900) and a `phone` (Pixel 7) Playwright project; `visual-smoke` checking Browse structure at phone / tablet / desktop in light and dark and saving screenshots to `test-results/`.

- [ ] **Step 1: Extract the helper and make suffixes collision-proof**

`web/e2e/helpers.ts`:
```ts
import { expect, type Browser, type Page } from '@playwright/test';

export function uniqueSuffix(): string {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

export async function signIn(
  browser: Browser,
  digits: string,
  name: string,
  opts: { viewport?: { width: number; height: number }; colorScheme?: 'light' | 'dark' } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL: 'http://localhost:5173',
    viewport: opts.viewport,
    colorScheme: opts.colorScheme,
    geolocation: { latitude: 12.9716, longitude: 77.5946 },
    permissions: ['geolocation'],
  });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(digits);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  const { code } = await (await page.request.get(`/api/dev/otp/${encodeURIComponent('+91' + digits)}`)).json();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Sparks near you' })).toBeVisible();
  return page;
}
```
(On the phone layout the "Sparks near you" heading is screen-reader-only but present; Playwright's `toBeVisible` treats the `.sp-sr-only` 1px box as visible, which is acceptable here. If it is reported as hidden, assert `getByRole('region', { name: 'Sparks' })` instead for the phone project and say so in your report.)

Update `web/e2e/happy-path.spec.ts` to import `signIn`/`uniqueSuffix`, build digits as `` `98${suffix}01` `` / `` `98${suffix}02` `` with `const suffix = uniqueSuffix().slice(0, 6)`, and otherwise keep every assertion exactly as it is (create via the "Create" link, find the title with `getByText(title)`, click it, venue hidden then shown, host inbox text, `2/6 joined`). If a selector no longer matches because of the new shell, fix the selector, never an assertion.

- [ ] **Step 2: Add the visual smoke spec**

`web/e2e/visual-smoke.spec.ts`:
```ts
import { expect, test } from '@playwright/test';
import { signIn, uniqueSuffix } from './helpers';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

for (const size of SIZES) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`browse structure and screenshot · ${size.name} · ${scheme}`, async ({ browser }) => {
      const s = uniqueSuffix();
      const page = await signIn(browser, `97${s}01`, 'Smoke', {
        viewport: { width: size.width, height: size.height },
        colorScheme: scheme,
      });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await page.route('**/tile.openstreetmap.org/**', (route) =>
        route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64') }),
      );
      await page.reload();

      await expect(page.getByTestId('map-canvas')).toBeVisible();
      await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
      if (size.name === 'phone') {
        await expect(page.getByRole('region', { name: 'Sparks' })).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
        await expect(page.getByRole('complementary', { name: 'Sparks' })).toHaveCount(0);
      } else {
        await expect(page.getByRole('complementary', { name: 'Sparks' })).toBeVisible();
        await expect(page.getByRole('link', { name: /Create Spark/ })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Sparks' })).toHaveCount(0);
      }
      await expect(page.getByRole('searchbox', { name: 'Search Sparks' })).toBeVisible();
      await expect(page.getByRole('group', { name: 'Category' }).getByRole('button')).toHaveCount(7);

      await page.screenshot({ path: `test-results/browse-${size.name}-${scheme}.png` });
      expect(errors).toEqual([]);
    });
  }
}
```

- [ ] **Step 3: Update the Playwright config for two projects**

In `web/playwright.config.ts`, remove the top-level `...devices['Pixel 7']` from `use` (keep `baseURL`), and add:
```ts
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testMatch: /happy-path\.spec\.ts/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /happy-path\.spec\.ts/ },
    { name: 'smoke', testMatch: /visual-smoke\.spec\.ts/ },
  ],
```
Keep the existing `webServer` block unchanged.

- [ ] **Step 4: Run the e2e suite**

Make sure ports 3000 and 5173 are free (`lsof -nP -iTCP:3000 -iTCP:5173 -sTCP:LISTEN` shows nothing); the config starts the servers itself. Run: `npm run e2e`
Expected: the happy path passes in the `desktop` and `phone` projects; the smoke spec passes 6 variants and writes `test-results/browse-{phone,tablet,desktop}-{light,dark}.png`. If any assertion fails because of a product defect, stop and report it with the Playwright error context instead of weakening the assertion. Open two or three of the screenshots and describe what you see in your report (layout, theme, anything visibly broken).

- [ ] **Step 5: Final verification and commit**

Run: `npx vitest run && npm run build && npm run size` — Expected: all pass; record the final bundle numbers next to the Task 1 baseline.
```bash
git add -A web && git commit -m "test(e2e): shared sign-in helper, phone and desktop happy path, visual smoke at three sizes"
```

---

## Self-Review

**Spec coverage (this plan's scope)**

| Spec requirement | Task |
|---|---|
| Tokens (colour light/dark, type scale, radii, spacing, elevation, focus), contrast ≥ AA | 1 |
| Inter self-hosted Latin subset; reduced-transparency fallback | 1 |
| Icon set (23 hand-authored SVG icons), no emoji | 2 |
| Primitives: Button, Chip, Badge, CapacityBar, Skeleton | 3, 4 |
| `useBreakpoint`, colour scheme, reduced motion, motion presets, `LazyMotion`/`MotionConfig` | 5 |
| Themed tiles from env, OSM dev fallback, attribution always visible, SVG pins, 500 m circle, persistent map, flyTo / reduced-motion setView | 6 (attribution position/visibility asserted in Task 11) |
| Phone sheet: 3 snap points, velocity-aware, handle button, spring, drag only from grab area | 7 |
| Browse: list, category chips, search, area picker, outside-Bengaluru/denied handling, stale guards, loading/empty/error, row stagger, countdown/live badges, capacity bar | 8 |
| AppShell: persistent map + panel/sheet by breakpoint, top actions with unread badge, phone tab bar, selection from route | 9 |
| Routes wired; old Browse/Layout/SparkCard/SparkMap retired; legacy pages keep working | 10 |
| Phone + desktop e2e, three-size light/dark smoke screenshots, bundle report | 11 |

Not in this plan (by design, covered by plans 2–3): Spark detail redesign, Create, sign-in card, inbox drawer, admin, Segmented/Field/Avatar/Toast/Dialog/Drawer, shared-element transition, axe checks, reduced-motion e2e, final bundle comparison.

**Placeholder scan:** none. The font stylesheet filename and the CARTO URL/key format are explicit instructions to read the installed package / current CARTO documentation, not unresolved placeholders.

**Type/name consistency:** `LatLng` is defined in both `MapCanvas.tsx` and `useBrowseState.ts` with the same shape; `BrowseState` fields match the `state()` factory in `BrowsePanel.test.tsx`; `Snap`, `SNAP_ORDER`, `snapHeights`, `nearestSnap` are used identically in `Sheet.tsx` and the tests; the `sp-` class names in CSS match the component markup; `design/index.ts` exports are the names imported by features.
