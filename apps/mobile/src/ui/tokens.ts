import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  pill: 999,
} as const;

export type Palette = {
  bg: string;
  surface: string;
  surfaceElevated: string;
  text: string;
  textSecondary: string;
  accent: string;
  onAccent: string;
  border: string;
  danger: string;
};

export const palettes: Record<'light' | 'dark', Palette> = {
  light: {
    bg: '#FFFFFF',
    surface: '#F2F2F7',
    surfaceElevated: '#FFFFFF',
    text: '#111111',
    textSecondary: '#6B6B70',
    accent: '#E8443A',
    onAccent: '#FFFFFF',
    border: '#E5E5EA',
    danger: '#C0392B',
  },
  dark: {
    bg: '#000000',
    surface: '#1C1C1E',
    surfaceElevated: '#2C2C2E',
    text: '#FFFFFF',
    textSecondary: '#9A9AA0',
    accent: '#FF6B5E',
    onAccent: '#000000',
    border: '#2C2C2E',
    danger: '#FF6B5E',
  },
};

export type Theme = {
  scheme: 'light' | 'dark';
  colors: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
};

export function useTheme(): Theme {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return useMemo(() => ({ scheme, colors: palettes[scheme], spacing, radius }), [scheme]);
}
