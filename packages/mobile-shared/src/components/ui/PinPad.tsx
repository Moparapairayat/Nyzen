import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../../hooks/useTheme';
import { haptics } from '../../services/haptics';
import { authService } from '../../services/ui/auth';

const PIN_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'back'],
] as const;
type PinKey = (typeof PIN_ROWS)[number][number];

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

export type PinPolicy = { minLength: number; maxLength: number };

/** How long a transaction PIN may be, from the server; six digits until it answers. */
export function usePinPolicy(): PinPolicy {
  const [policy, setPolicy] = useState<PinPolicy>({ minLength: 6, maxLength: 6 });
  useEffect(() => {
    let active = true;
    authService
      .getPinPolicy()
      .then((response) => {
        if (!active) return;
        const minLength = Number(response.data?.min_length ?? 6);
        const maxLength = Number(response.data?.max_length ?? minLength);
        if (Number.isFinite(minLength) && Number.isFinite(maxLength)) {
          setPolicy({ minLength, maxLength: Math.max(minLength, maxLength) });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return policy;
}

type PinPadProps = {
  pin: string;
  onChange: (pin: string) => void;
  /** Called with the full PIN: on the last digit, or from Confirm when the length can vary. */
  onComplete: (pin: string) => void;
  policy: PinPolicy;
  busy?: boolean;
  error?: string | null;
  /** Shown under the dots when there is no error. */
  hint?: string;
  onBiometric?: () => void;
  /** The PIN was accepted: the dots turn green and a tick shows. */
  success?: boolean;
};

/** PIN dots over a round-key keypad, three keys a row on any screen width. */
export function PinPad({ pin, onChange, onComplete, policy, busy, error, hint, onBiometric, success }: PinPadProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fixedLength = policy.minLength === policy.maxLength;
  const slots = fixedLength ? policy.maxLength : Math.max(policy.minLength, pin.length);
  const shake = useRef(new Animated.Value(0)).current;

  // A wrong PIN shakes the dots, like a head saying no.
  useEffect(() => {
    if (!error) return;
    shake.setValue(0);
    Animated.sequence(
      [10, -10, 8, -8, 4, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 45, useNativeDriver: true })),
    ).start();
  }, [error, shake]);

  const pressKey = (key: PinKey) => {
    if (busy || success) return;
    haptics.select();
    if (key === 'bio') {
      onBiometric?.();
      return;
    }
    if (key === 'back') {
      onChange(pin.slice(0, -1));
      return;
    }
    if (pin.length >= policy.maxLength) return;
    const next = pin + key;
    onChange(next);
    if (fixedLength && next.length === policy.maxLength) {
      // Let the last dot fill before moving on.
      setTimeout(() => onComplete(next), 140);
    }
  };

  return (
    <View>
      <AnimatedView style={[styles.dots, { transform: [{ translateX: shake }] }]}>
        {Array.from({ length: slots }).map((_, index) => (
          <View
            key={index}
            style={[
              styles.dot,
              (success || index < pin.length) && styles.dotFilled,
              success ? styles.dotSuccess : error ? styles.dotError : null,
            ]}
          />
        ))}
      </AnimatedView>
      <View style={styles.hintRow}>
        {success ? (
          <AppIcon name="checkCircle" size={16} color={colors.success} weight="fill" />
        ) : busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : error ? (
          <AppIcon name="alertCircle" size={15} color={colors.danger} weight="fill" />
        ) : null}
        <Text
          style={[styles.hint, success ? { color: colors.success } : error && !busy ? { color: colors.danger } : null]}
        >
          {success
            ? 'Approved'
            : busy
              ? 'Checking…'
              : (error ?? hint ?? `Enter your ${fixedLength ? `${policy.maxLength}-digit ` : ''}PIN`)}
        </Text>
      </View>

      <View style={styles.keypad}>
        {PIN_ROWS.map((row) => (
          <View key={row.join('')} style={styles.keyRow}>
            {row.map((key) => {
              const hidden = key === 'bio' && !onBiometric;
              const digit = key !== 'bio' && key !== 'back';
              return (
                <View key={key} style={styles.keyCell}>
                  {hidden ? null : (
                    <Pressable
                      style={({ pressed }) => [styles.key, digit && styles.keyDigit, pressed && styles.keyPressed]}
                      onPress={() => pressKey(key)}
                      disabled={busy || success}
                      accessibilityRole="button"
                      accessibilityLabel={key === 'back' ? 'Delete' : key === 'bio' ? 'Use fingerprint' : key}
                    >
                      {key === 'back' ? (
                        <AppIcon name="backspace" size={26} color={colors.text} weight="regular" />
                      ) : key === 'bio' ? (
                        <AppIcon name="fingerprint" size={30} color={colors.primary} weight="regular" />
                      ) : (
                        <Text style={styles.keyText}>{key}</Text>
                      )}
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </View>

      {!fixedLength ? (
        <Pressable
          style={[styles.confirm, (pin.length < policy.minLength || busy) && styles.confirmDisabled]}
          disabled={pin.length < policy.minLength || busy}
          onPress={() => onComplete(pin)}
          accessibilityRole="button"
        >
          <Text style={styles.confirmText}>Confirm</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type ThemeColors = typeof import('./theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 14,
    },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    dotFilled: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    dotError: {
      borderColor: colors.danger,
    },
    dotSuccess: {
      borderColor: colors.success,
      backgroundColor: colors.success,
    },
    hintRow: {
      marginTop: spacing.s + 4,
      minHeight: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    hint: {
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    keypad: {
      marginTop: spacing.s,
      gap: spacing.s + 2,
    },
    keyRow: {
      flexDirection: 'row',
    },
    keyCell: {
      flex: 1,
      alignItems: 'center',
    },
    key: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keyDigit: {
      backgroundColor: colors.surfaceAlt,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    confirm: {
      marginTop: spacing.m,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    confirmDisabled: {
      opacity: 0.45,
    },
    confirmText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
