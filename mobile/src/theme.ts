import { useSyncExternalStore } from 'react';
import { Appearance, StyleSheet } from 'react-native';
import { getThemeChoice, type ThemeChoice } from './appearance';

// Two palettes: Light or Dark. The app uses the choice the user made under You → Theme, or follows
// the phone when the choice is System. Changing the choice updates every screen straight away.
// Design tokens from the approved "Spark mobile" design: mint-grey surfaces, deep ink, one green accent.
const light = {
  bg: '#F4F6F3',
  surface: '#FFFFFF',
  chip: '#EEF3F0',
  border: '#EDF1EE',
  ink: '#0E1714',
  inkSoft: '#3A4A43',
  muted: '#6B7A72',
  faint: '#8FA399',
  primary: '#0E8C6A',
  primarySoft: '#E6F4EE',
  accent: '#E0643A',
  accentSoft: '#FCEBDF',
  danger: '#B3261E',
  onPrimary: '#FFFFFF',
  dark: '#0E1714',
};

const dark = {
  bg: '#0E1714',
  surface: '#17221E',
  chip: '#1E2B26',
  border: '#243029',
  ink: '#F4F6F3',
  inkSoft: '#C5D0CA',
  muted: '#9AA8A1',
  faint: '#6F7F77',
  primary: '#2BB08A',
  primarySoft: '#18302A',
  accent: '#F07A4F',
  accentSoft: '#3A241B',
  danger: '#F2857D',
  onPrimary: '#0E1714',
  dark: '#0A0F0D',
};

type Palette = typeof light;

let choice: ThemeChoice = getThemeChoice();
let palette: Palette = resolvePalette();
// Goes up each time the colours change, so styles built from them know to rebuild.
let version = 0;
const listeners = new Set<() => void>();

function isDarkNow(): boolean {
  return choice === 'dark' || (choice === 'system' && Appearance.getColorScheme() === 'dark');
}

function resolvePalette(): Palette {
  return isDarkNow() ? dark : light;
}

function applyPalette() {
  palette = resolvePalette();
  version += 1;
  listeners.forEach((listener) => listener());
}

/** Whether the dark look is showing right now. */
export function isDarkMode(): boolean {
  return isDarkNow();
}

/** The colours in use right now. Read them when rendering: after a change, the next read gives the new colour. */
export const colors: Palette = new Proxy({} as Palette, {
  get: (_target, key: string) => palette[key as keyof Palette],
});

/** Switches the look straight away: every screen redraws with the new colours. */
export function setTheme(next: ThemeChoice) {
  choice = next;
  applyPalette();
}

// When the choice is System, follow the phone if its Light/Dark setting changes.
Appearance.addChangeListener(() => {
  if (choice === 'system') applyPalette();
});

/**
 * Styles that use the colours. Built with StyleSheet.create, but rebuilt when the theme changes,
 * so a screen that reads `styles.card` always gets the colours in use now.
 */
export function themedStyles<T extends object>(make: () => T): T {
  let built: T | null = null;
  let builtVersion = -1;
  return new Proxy({} as T, {
    get: (_target, key) => {
      if (built === null || builtVersion !== version) {
        built = make();
        builtVersion = version;
      }
      return Reflect.get(built, key);
    },
  }) as T;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Use this in the root component. Re-renders the app whenever the theme changes. */
export function useThemeVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

export const radius = { sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const type = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -1.1, lineHeight: 36 },
  title: { fontSize: 22, fontWeight: '800' as const, letterSpacing: -0.5 },
  headline: { fontSize: 17, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  get caption() {
    return { fontSize: 14, fontWeight: '500' as const, color: colors.muted };
  },
  label: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.2 },
};
