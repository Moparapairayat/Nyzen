import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { fonts } from '../../../components/ui';

type AuthButtonProps = {
  label: string;
  onPress: () => void;
  /** Jade gradient for the main action, frosted glass for the rest. */
  variant?: 'primary' | 'glass';
  icon?: AppIconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The onboarding's buttons, for every signed-out screen. */
export function AuthButton({ label, onPress, variant = 'primary', icon, loading, disabled, style }: AuthButtonProps) {
  const inactive = Boolean(disabled || loading);
  const content = loading ? (
    <ActivityIndicator color="#FFFFFF" />
  ) : (
    <>
      {icon ? <AppIcon name={icon} size={20} color="#FFFFFF" weight={variant === 'primary' ? 'bold' : 'regular'} /> : null}
      <Text style={styles.label}>{label}</Text>
    </>
  );

  return (
    <Pressable
      style={({ pressed }) => [styles.base, variant === 'glass' && styles.glass, disabled && styles.disabled, pressed && !inactive && styles.pressed, style]}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={['#14B8A0', '#007A6C']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fill}>
          {content}
        </LinearGradient>
      ) : (
        content
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fill: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  glass: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  label: {
    fontSize: 16,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
});
