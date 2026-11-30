import { Appearance } from 'react-native';

// Two palettes: the app follows the phone's Light or Dark setting. Read once at launch, so a change
// made while the app is open takes effect the next time it opens.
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

export const isDark = Appearance.getColorScheme() === 'dark';
export const colors: Record<keyof typeof light, string> = isDark ? dark : light;

export const radius = { sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const type = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -1.1, lineHeight: 36 },
  title: { fontSize: 22, fontWeight: '800' as const, letterSpacing: -0.5 },
  headline: { fontSize: 17, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 14, fontWeight: '500' as const, color: colors.muted },
  label: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.2 },
} as const;
