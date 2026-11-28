import {
  StyleSheet,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfacePressed: string;
  border: string;
  borderSubtle: string;
  primary: string;
  primaryDark: string;
  primaryMuted: string;
  secondary: string;
  secondaryDark: string;
  secondaryMuted: string;
  success: string;
  successMuted: string;
  warning: string;
  warningMuted: string;
  danger: string;
  dangerMuted: string;
  info: string;
  infoMuted: string;
  purple: string;
  purpleMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  heatmap0: string;
  heatmap1: string;
  heatmap2: string;
  heatmap3: string;
  heatmap4: string;
  cardioDot: string;
}

export const darkColors: ThemeColors = {
  // Core surfaces (Dark Mode Native)
  background: '#0D0D0F',
  surface: '#18181B',
  surfaceElevated: '#222228',
  surfacePressed: '#2B2B33',
  border: '#27272A',
  borderSubtle: '#1F1F24',

  // Brand accents
  primary: '#F97316', // Vibrant Orange
  primaryDark: '#EA580C',
  primaryMuted: 'rgba(249, 115, 22, 0.16)',
  secondary: '#84CC16', // Vibrant Lime Green
  secondaryDark: '#65A30D',
  secondaryMuted: 'rgba(132, 204, 22, 0.16)',

  // Semantic colors
  success: '#84CC16',
  successMuted: 'rgba(132, 204, 22, 0.15)',
  warning: '#F59E0B',
  warningMuted: 'rgba(245, 158, 11, 0.15)',
  danger: '#EF4444',
  dangerMuted: 'rgba(239, 68, 68, 0.16)',
  info: '#38BDF8',
  infoMuted: 'rgba(56, 189, 248, 0.16)',
  purple: '#A855F7',
  purpleMuted: 'rgba(168, 85, 247, 0.16)',

  // Text
  textPrimary: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
  textInverse: '#09090B',

  // Heatmap levels
  heatmap0: '#1C1C21',
  heatmap1: 'rgba(249, 115, 22, 0.28)',
  heatmap2: 'rgba(249, 115, 22, 0.52)',
  heatmap3: 'rgba(249, 115, 22, 0.78)',
  heatmap4: '#F97316',
  cardioDot: '#38BDF8',
};

export const lightColors: ThemeColors = {
  // Core surfaces (Light Mode Clean)
  background: '#F4F4F7',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F2F6',
  surfacePressed: '#E4E6EE',
  border: '#E2E4EC',
  borderSubtle: '#ECEEF4',

  // Brand accents
  primary: '#EA580C',
  primaryDark: '#C2410C',
  primaryMuted: 'rgba(234, 88, 12, 0.12)',
  secondary: '#65A30D',
  secondaryDark: '#4D7C0F',
  secondaryMuted: 'rgba(101, 163, 13, 0.14)',

  // Semantic colors
  success: '#16A34A',
  successMuted: 'rgba(22, 163, 74, 0.13)',
  warning: '#D97706',
  warningMuted: 'rgba(217, 119, 6, 0.13)',
  danger: '#DC2626',
  dangerMuted: 'rgba(220, 38, 38, 0.12)',
  info: '#0284C7',
  infoMuted: 'rgba(2, 132, 199, 0.12)',
  purple: '#7C3AED',
  purpleMuted: 'rgba(124, 58, 237, 0.12)',

  // Text
  textPrimary: '#111318',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  textInverse: '#FFFFFF',

  // Heatmap levels
  heatmap0: '#E5E7EB',
  heatmap1: 'rgba(234, 88, 12, 0.25)',
  heatmap2: 'rgba(234, 88, 12, 0.48)',
  heatmap3: 'rgba(234, 88, 12, 0.74)',
  heatmap4: '#EA580C',
  cardioDot: '#0284C7',
};

let currentThemeMode: ThemeMode = 'dark';

export const colors: ThemeColors = { ...darkColors };

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const typography: Record<
  | 'hero'
  | 'title'
  | 'subtitle'
  | 'body'
  | 'bodyBold'
  | 'caption'
  | 'micro'
  | 'metricLarge'
  | 'metricMedium',
  TextStyle
> = {
  hero: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  body: {
    fontSize: 14,
    fontWeight: '400',
    color: colors.textPrimary,
  },
  bodyBold: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  micro: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  metricLarge: {
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
  metricMedium: {
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: colors.textPrimary,
  },
};

export const SET_TYPE_META: Record<
  'W' | 'N' | 'D' | 'F',
  { label: string; short: string; color: string; bg: string }
> = {
  W: {
    label: 'Aquecimento',
    short: 'W',
    color: colors.info,
    bg: colors.infoMuted,
  },
  N: {
    label: 'Trabalho',
    short: 'N',
    color: colors.primary,
    bg: colors.primaryMuted,
  },
  D: {
    label: 'Drop-set',
    short: 'D',
    color: colors.purple,
    bg: colors.purpleMuted,
  },
  F: {
    label: 'Falha',
    short: 'F',
    color: colors.danger,
    bg: colors.dangerMuted,
  },
};

export function getThemeMode(): ThemeMode {
  return currentThemeMode;
}

export function applyThemePalette(mode: ThemeMode): void {
  currentThemeMode = mode;
  const source = mode === 'light' ? lightColors : darkColors;
  Object.assign(colors, source);

  typography.hero = { ...typography.hero, color: colors.textPrimary };
  typography.title = { ...typography.title, color: colors.textPrimary };
  typography.subtitle = { ...typography.subtitle, color: colors.textPrimary };
  typography.body = { ...typography.body, color: colors.textPrimary };
  typography.bodyBold = { ...typography.bodyBold, color: colors.textPrimary };
  typography.caption = { ...typography.caption, color: colors.textSecondary };
  typography.micro = { ...typography.micro, color: colors.textMuted };
  typography.metricLarge = { ...typography.metricLarge, color: colors.textPrimary };
  typography.metricMedium = { ...typography.metricMedium, color: colors.textPrimary };

  SET_TYPE_META.W.color = colors.info;
  SET_TYPE_META.W.bg = colors.infoMuted;
  SET_TYPE_META.N.color = colors.primary;
  SET_TYPE_META.N.bg = colors.primaryMuted;
  SET_TYPE_META.D.color = colors.purple;
  SET_TYPE_META.D.bg = colors.purpleMuted;
  SET_TYPE_META.F.color = colors.danger;
  SET_TYPE_META.F.bg = colors.dangerMuted;
}

export function createThemedStyles<T extends NamedStyles<T>>(
  factory: () => T
): () => T {
  let cachedDark: T | null = null;
  let cachedLight: T | null = null;
  return () => {
    if (currentThemeMode === 'light') {
      if (!cachedLight) cachedLight = StyleSheet.create(factory());
      return cachedLight;
    }
    if (!cachedDark) cachedDark = StyleSheet.create(factory());
    return cachedDark;
  };
}
