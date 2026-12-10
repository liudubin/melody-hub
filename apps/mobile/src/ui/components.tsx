import { type ReactNode, useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useTheme, type Theme } from './tokens';

export function createStyles(theme: Theme) {
  return StyleSheet.create({
    button: {
      backgroundColor: theme.colors.accent,
      borderRadius: theme.radius.pill,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: theme.spacing.sm,
      minHeight: 44,
    },
    buttonSecondary: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
    },
    buttonDisabled: { opacity: 0.45 },
    buttonText: { color: theme.colors.onAccent, fontSize: 16, fontWeight: '600' },
    buttonTextSecondary: { color: theme.colors.accent },
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      padding: theme.spacing.lg,
      gap: theme.spacing.sm,
    },
    title: { color: theme.colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
    h2: { color: theme.colors.text, fontSize: 17, fontWeight: '600' },
    body: { color: theme.colors.text, fontSize: 15, lineHeight: 21 },
    caption: { color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18 },
    mono: { color: theme.colors.text, fontSize: 12, fontFamily: 'Menlo' },
    input: {
      backgroundColor: theme.colors.surfaceElevated,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: theme.radius.md,
      color: theme.colors.text,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm + 2,
      fontSize: 14,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
    badge: {
      backgroundColor: theme.colors.surfaceElevated,
      borderColor: theme.colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: theme.radius.pill,
      paddingHorizontal: theme.spacing.sm + 2,
      paddingVertical: 2,
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border },
    center: { alignItems: 'center', justifyContent: 'center' },
    danger: { color: theme.colors.danger },
    accent: { color: theme.colors.accent },
    flex: { flex: 1 },
  });
}

export function useStyles() {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

export type ButtonProps = {
  title: string;
  onPress?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
  loading?: boolean;
  testID?: string;
};

export function Button({ title, onPress, disabled, variant = 'primary', style, icon, loading, testID }: ButtonProps) {
  const styles = useStyles();
  const theme = useTheme();
  const secondary = variant === 'secondary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        (disabled || loading) && styles.buttonDisabled,
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={secondary ? theme.colors.accent : theme.colors.onAccent} />
      ) : (
        icon
      )}
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const styles = useStyles();
  return <Text style={[styles.h2, style]}>{children}</Text>;
}

export function Label({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const styles = useStyles();
  return (
    <Text style={[styles.caption, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const styles = useStyles();
  return (
    <Text style={[styles.body, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.badge}>
      <Text style={styles.caption}>{children}</Text>
    </View>
  );
}
