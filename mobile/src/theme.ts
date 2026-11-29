// Design tokens from the approved "Spark mobile" design: mint-grey surfaces, deep ink, one green accent.
export const colors = {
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
} as const;

export const radius = { sm: 12, md: 16, lg: 22, xl: 28, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const type = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -1.1, lineHeight: 36 },
  title: { fontSize: 22, fontWeight: '800' as const, letterSpacing: -0.5 },
  headline: { fontSize: 17, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '500' as const, color: colors.muted },
  label: { fontSize: 12, fontWeight: '700' as const, letterSpacing: 0.2 },
} as const;
