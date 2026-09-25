import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../../hooks/useTheme';
import { haptics } from '../../services/haptics';
import { normalizePromoCode, type AppliedPromo } from '../../services/promoCodes';
import { formatCurrencyAmount, type CurrencyCode } from '../../services/currencyStore';

type ThemeColors = typeof import('./theme').lightColors;

// The project's react-native types lack Animated.View's JSX signature; same alias as PinPad.
const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Props = {
  /** The code in effect, if any. */
  value: AppliedPromo | null;
  currency: CurrencyCode;
  /** Check a code; resolve with what it saves, or throw an Error to show under the field. */
  onApply: (code: string) => Promise<AppliedPromo>;
  onChange: (promo: AppliedPromo | null) => void;
  disabled?: boolean;
};

/**
 * The checkout's promo code: a quiet "Have a promo code?" line that opens in place into a field
 * and Apply button, then settles into a chip with the saving once the server accepts the code.
 */
export function PromoCodeField({ value, currency, onApply, onChange, disabled = false }: Props) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shake = useRef(new Animated.Value(0)).current;

  const nudge = () => {
    shake.setValue(0);
    Animated.sequence(
      [10, -10, 6, -6, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 55, useNativeDriver: true })),
    ).start();
  };

  const apply = async (raw = code) => {
    const clean = normalizePromoCode(raw);
    if (!clean || checking) return;
    setChecking(true);
    setError(null);
    try {
      const promo = await onApply(clean);
      haptics.success();
      onChange(promo);
      setCode('');
      setOpen(false);
    } catch (err: any) {
      haptics.error();
      setError(err instanceof Error && err.message ? err.message : 'This code can’t be used here.');
      nudge();
    } finally {
      setChecking(false);
    }
  };

  const paste = async () => {
    try {
      const text = normalizePromoCode(await Clipboard.getStringAsync());
      if (!text) return;
      haptics.select();
      setCode(text);
      setError(null);
      void apply(text);
    } catch {
      // Clipboard unavailable; typing still works.
    }
  };

  if (value) {
    return (
      <View style={styles.applied}>
        <View style={styles.appliedIcon}>
          <AppIcon name="tag" size={15} color={colors.success} weight="fill" />
        </View>
        <View style={styles.flex}>
          <Text style={styles.appliedCode}>{value.code} applied</Text>
          <Text style={styles.appliedSave}>
            You save {formatCurrencyAmount(value.discount, currency)}
            {value.title ? ` · ${value.title}` : ''}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            haptics.select();
            onChange(null);
          }}
          hitSlop={10}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${value.code}`}
          style={styles.remove}
        >
          <AppIcon name="close" size={14} color={colors.muted} />
        </Pressable>
      </View>
    );
  }

  if (!open) {
    return (
      <Pressable
        style={styles.closed}
        onPress={() => {
          haptics.select();
          setOpen(true);
        }}
        disabled={disabled}
        accessibilityRole="button"
      >
        <AppIcon name="tag" size={16} color={colors.primary} />
        <Text style={styles.closedText}>Have a promo code?</Text>
        <AppIcon name="chevronRight" size={14} color={colors.muted} />
      </Pressable>
    );
  }

  const canApply = normalizePromoCode(code).length > 0 && !checking && !disabled;

  return (
    <View>
      <AnimatedView
        style={[styles.field, error ? styles.fieldError : null, { transform: [{ translateX: shake }] }]}
      >
        <AppIcon name="tag" size={16} color={error ? colors.danger : colors.muted} />
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={(text) => {
            setCode(normalizePromoCode(text));
            if (error) setError(null);
          }}
          placeholder="Promo code"
          placeholderTextColor={colors.muted}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void apply()}
          editable={!checking && !disabled}
          accessibilityLabel="Promo code"
        />
        {!code ? (
          <Pressable onPress={() => void paste()} hitSlop={8} style={styles.paste} accessibilityRole="button">
            <Text style={styles.pasteText}>Paste</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => void apply()}
          disabled={!canApply}
          style={[styles.applyBtn, !canApply && styles.applyBtnOff]}
          accessibilityRole="button"
          accessibilityLabel="Apply promo code"
        >
          {checking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.applyText}>Apply</Text>
          )}
        </Pressable>
      </AnimatedView>
      {error ? (
        <View style={styles.errorRow}>
          <AppIcon name="alertCircle" size={13} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <Pressable
          onPress={() => {
            setOpen(false);
            setCode('');
          }}
          hitSlop={8}
          style={styles.cancel}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    closed: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s + 4,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    closedText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: spacing.m,
      paddingRight: 5,
      height: 52,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    fieldError: {
      borderColor: colors.danger,
    },
    input: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      fontFamily: fonts.bold,
      letterSpacing: 1,
      color: colors.text,
    },
    paste: {
      paddingHorizontal: spacing.xs,
    },
    pasteText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    applyBtn: {
      minWidth: 76,
      height: 40,
      paddingHorizontal: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.m,
      backgroundColor: colors.primary,
    },
    applyBtnOff: {
      opacity: 0.4,
    },
    applyText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    errorRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      paddingHorizontal: 2,
    },
    errorText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    cancel: {
      alignSelf: 'flex-end',
      marginTop: spacing.xs,
      paddingVertical: 4,
    },
    cancelText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    applied: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    appliedIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.18)' : '#FFFFFF',
    },
    appliedCode: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: 0.5,
    },
    appliedSave: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.success,
    },
    remove: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
    },
  });
