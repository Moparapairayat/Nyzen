import React from 'react';
import { Platform, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, radius, shadows, spacing, typography, pressStyles } from '../theme';
import { useTheme } from '../../../../../hooks/useTheme';

type AppButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  leftIcon?: React.ReactNode;
};

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  style,
  leftIcon,
}: AppButtonProps) {
  const { isDark } = useTheme();
  const gradientColors =
    variant === 'primary'
      ? isDark
        ? ['#A070FF', '#6B2FCF']
        : ['#8E44FF', '#6A38C2']
      : isDark
        ? ['rgba(36, 29, 72, 0.96)', 'rgba(29, 22, 63, 0.96)']
        : ['#F2ECFF', '#E9E1FF'];

  return (
    <Pressable
      android_ripple={
        Platform.OS === 'android'
          ? { color: isDark ? 'rgba(142, 68, 255, 0.2)' : 'rgba(106, 56, 194, 0.16)', borderless: false }
          : undefined
      }
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary'
          ? [styles.primary, isDark && styles.primaryDark]
          : [styles.ghost, isDark && styles.ghostDark],
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientFill}
      />
      {variant === 'primary' ? (
        <LinearGradient
          colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0)']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.primarySheen}
        />
      ) : null}
      <View style={styles.content}>
        {leftIcon ? <View style={styles.iconWrap}>{leftIcon}</View> : null}
        <Text
          style={[
            styles.label,
            variant === 'primary'
              ? [styles.primaryLabel, isDark && styles.primaryLabelDark]
              : [styles.ghostLabel, isDark && styles.ghostLabelDark],
          ]}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderColor: colors.buttonBorder,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    minHeight: 54,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gradientFill: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  primarySheen: {
    height: '44%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  primary: {
    borderColor: 'rgba(106, 56, 194, 0.46)',
    ...shadows.heavy,
  },
  primaryDark: {
    borderColor: 'rgba(182, 132, 255, 0.4)',
  },
  ghost: {
    borderColor: 'rgba(106, 56, 194, 0.32)',
    shadowColor: '#2A2150',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  ghostDark: {
    borderColor: 'rgba(166, 107, 255, 0.3)',
    shadowColor: '#000000',
    shadowOpacity: 0.24,
  },
  label: {
    fontFamily: typography.bodyBold,
    fontSize: 16,
    letterSpacing: 0.2,
    zIndex: 1,
  },
  content: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    zIndex: 1,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  primaryLabel: {
    color: '#F8FCFF',
  },
  primaryLabelDark: {
    color: '#F5FBFF',
  },
  ghostLabel: {
    color: '#5A33A8',
  },
  ghostLabelDark: {
    color: '#D9C2FF',
  },
  pressed: pressStyles.button,
  disabled: {
    opacity: 0.6,
  },
});
