import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useLanguage } from '../lib/hooks/useLanguage';
import { useTheme } from '../lib/hooks/useTheme';
import { fonts, radius, spacing, ThemeColors, ThemeShadows } from './theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  labelStyle?: TextStyle | TextStyle[];
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled,
  loading = false,
  fullWidth = true,
  leftIcon,
  rightIcon,
  style,
  labelStyle,
}: ButtonProps) {
  const { t } = useLanguage();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        size === 'sm' && styles.sizeSm,
        size === 'md' && styles.sizeMd,
        size === 'lg' && styles.sizeLg,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'ghost' && styles.ghost,
        variant === 'danger' && styles.danger,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'secondary' || variant === 'ghost' ? colors.primary : colors.white}
        />
      ) : (
        <View style={styles.contentRow}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text
            style={[
              styles.label,
              size === 'sm' && styles.labelSm,
              size === 'lg' && styles.labelLg,
              variant === 'secondary' && styles.labelSecondary,
              variant === 'ghost' && styles.labelGhost,
              variant === 'danger' && styles.labelDanger,
              labelStyle,
            ]}
          >
            {t(label)}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors, shadows: ThemeShadows) =>
  StyleSheet.create({
    base: {
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    fullWidth: {
      width: '100%',
    },
    sizeSm: {
      minHeight: 40,
      paddingVertical: spacing.s,
      borderRadius: radius.m,
    },
    sizeMd: {
      minHeight: 48,
      paddingVertical: spacing.s + 4,
    },
    sizeLg: {
      minHeight: 54,
      paddingVertical: spacing.m - 2,
      borderRadius: radius.xl,
    },
    primary: {
      backgroundColor: colors.primary,
      ...shadows.lift,
    },
    secondary: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      ...shadows.soft,
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: colors.borderLight,
    },
    danger: {
      backgroundColor: colors.danger,
      ...shadows.lift,
    },
    label: {
      color: colors.white,
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 20,
      letterSpacing: 0.2,
    },
    labelSm: {
      fontSize: 13,
      lineHeight: 18,
    },
    labelLg: {
      fontSize: 16,
      lineHeight: 22,
    },
    labelSecondary: {
      color: colors.text,
    },
    labelGhost: {
      color: colors.primaryDark,
    },
    labelDanger: {
      color: colors.white,
    },
    contentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconLeft: {
      marginRight: spacing.s,
    },
    iconRight: {
      marginLeft: spacing.s,
    },
    pressed: {
      opacity: 0.92,
      transform: [{ scale: 0.995 }],
    },
    disabled: {
      opacity: 0.55,
    },
  });
