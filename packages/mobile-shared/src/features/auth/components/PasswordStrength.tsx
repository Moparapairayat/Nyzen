import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

const LEVELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

/** bcrypt reads only the first 72 bytes; the server turns away anything longer. */
export const PASSWORD_MAX_BYTES = 72;

/**
 * The password rule the server applies, checked as someone types: 8+ characters with upper and
 * lower case letters and a number. (The server also turns away passwords from data breaches.)
 */
export function passwordStrength(password: string) {
  const checks: Array<[boolean, string]> = [
    [password.length >= 8, '8+ characters'],
    [/[A-Z]/.test(password), 'A–Z'],
    [/[a-z]/.test(password), 'a–z'],
    [/\d/.test(password), '0–9'],
  ];
  const score = checks.filter(([ok]) => ok).length;
  const tooLong = new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES;
  return { checks, score, tooLong, strong: score === checks.length && !tooLong };
}

/** The four-bar meter and the rule chips shown under a new-password field. */
export function PasswordStrength({ password }: { password: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { checks, score, strong } = passwordStrength(password);
  const tone = strong ? colors.success : score >= 2 ? colors.warning : colors.danger;

  return (
    <>
      <View style={styles.meterRow}>
        <View style={styles.meter}>
          {[1, 2, 3, 4].map((index) => (
            <View
              key={index}
              style={[styles.meterBar, password && index <= score ? { backgroundColor: tone } : null]}
            />
          ))}
        </View>
        {password ? <Text style={[styles.level, { color: tone }]}>{LEVELS[score]}</Text> : null}
      </View>
      <View style={styles.checks}>
        {checks.map(([ok, label]) => (
          <View key={label} style={[styles.check, ok && styles.checkOk]}>
            <AppIcon
              name={ok ? 'check' : 'circle'}
              size={11}
              color={ok ? colors.success : colors.muted}
              weight="bold"
            />
            <Text style={[styles.checkText, ok && { color: colors.success }]}>{label}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    meterRow: {
      marginTop: -spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    meter: {
      flex: 1,
      flexDirection: 'row',
      gap: 6,
    },
    meterBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    level: {
      minWidth: 58,
      textAlign: 'right',
      fontSize: 12,
      fontFamily: fonts.bold,
    },
    checks: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    checkOk: {
      backgroundColor: 'rgba(52,211,153,0.12)',
    },
    checkText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
  });
