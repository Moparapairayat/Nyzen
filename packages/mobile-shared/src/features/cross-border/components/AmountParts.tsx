import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, AmountKeypad, applyAmountKey, fonts, radius, spacing } from '../../../ui';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { flagForCurrency } from '../../accounts/accountKit';
import { rateText, type TransferQuote } from '../quote';

/*
 * The amount step of a transfer abroad, shared by bank and wallet payouts:
 * which balance pays, the two amount boxes, and the fee and rate between them.
 */

type ThemeColors = typeof import('../../../ui/theme').lightColors;

function useStyles() {
  const { colors } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

/** The balances that can pay, as a row of chips; empty ones are dimmed but still choosable. */
export function SourcePicker({
  balances,
  source,
  onChange,
}: {
  balances: Array<{ currency: string; amount: number }>;
  source: string;
  onChange: (currency: string) => void;
}) {
  const { styles } = useStyles();
  if (balances.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sources}>
      {balances.map((row) => {
        const on = row.currency === source;
        return (
          <Pressable
            key={row.currency}
            style={[styles.source, on && styles.sourceOn, row.amount <= 0 && !on && styles.sourceEmpty]}
            onPress={() => onChange(row.currency)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={styles.sourceFlag}>{flagForCurrency(row.currency)}</Text>
            <View>
              <Text style={[styles.sourceCode, on && styles.sourceCodeOn]}>{row.currency}</Text>
              <Text style={styles.sourceAmount}>{formatMoney(row.amount, row.currency)}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** One amount box; the one being typed in is outlined, tapping the other switches to it. */
export function AmountBox({
  label,
  shown,
  code,
  flag,
  active,
  onPress,
}: {
  label: string;
  shown: string;
  code: string;
  flag: string;
  active: boolean;
  onPress: () => void;
}) {
  const { styles } = useStyles();
  return (
    <Pressable
      style={[styles.box, active && styles.boxOn]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${shown || 0} ${code}`}
    >
      <View style={styles.flex}>
        <Text style={styles.boxLabel}>{label}</Text>
        <Text style={[styles.boxAmount, !shown && styles.placeholder]} numberOfLines={1} adjustsFontSizeToFit>
          {shown || '0'}
        </Text>
      </View>
      <View style={styles.code}>
        <Text style={styles.codeFlag}>{flag}</Text>
        <Text style={styles.codeText}>{code}</Text>
      </View>
    </Pressable>
  );
}

/** How the money gets from one box to the other, one line each, always in view. */
export function QuoteLedger({
  quote,
  quoting,
  source,
  payout,
  secondsLeft,
  arrives,
}: {
  quote: TransferQuote | null;
  quoting: boolean;
  source: string;
  payout: string;
  secondsLeft: number | null;
  arrives: string;
}) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.ledger}>
      <View style={styles.ledgerLine} />
      <View style={styles.step}>
        <View style={styles.stepDot} />
        <Text style={styles.stepLabel}>Our fee</Text>
        <Text style={styles.stepValue}>
          {quoting ? '…' : quote ? (quote.fee > 0 ? `− ${formatMoney(quote.fee, source)}` : 'Free') : '—'}
        </Text>
      </View>
      {source !== payout ? (
        <View style={styles.step}>
          <View style={styles.stepDot} />
          <Text style={styles.stepLabel}>Rate</Text>
          {quoting ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={styles.stepValue}>{quote ? `× ${rateText(quote.rate)}` : '—'}</Text>
          )}
          {secondsLeft !== null && !quoting ? (
            <View style={styles.timer}>
              <AppIcon name="clock" size={11} color={colors.primary} />
              <Text style={styles.timerText}>{secondsLeft}s</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.step}>
        <View style={styles.stepDot} />
        <Text style={styles.stepLabel}>Arrives</Text>
        <Text style={styles.stepValue}>{arrives}</Text>
      </View>
    </View>
  );
}

/** A red line under the boxes, for a price that can't go ahead. */
export function AmountError({ children }: { children?: React.ReactNode }) {
  const { styles } = useStyles();
  return <Text style={styles.error}>{children}</Text>;
}

/** Continue, with the total on it once the price is ready, over the number keys. */
export function AmountFooter({
  quote,
  source,
  ready,
  onContinue,
  onText,
}: {
  quote: TransferQuote | null;
  source: string;
  ready: boolean;
  onContinue: () => void;
  onText: (update: (previous: string) => string) => void;
}) {
  const { styles } = useStyles();
  return (
    <View style={styles.footer}>
      <ActionButton
        label={ready && quote ? `Continue · You pay ${formatMoney(quote.total, source)}` : 'Continue'}
        onPress={onContinue}
        disabled={!ready}
      />
      <View style={styles.keypad}>
        <AmountKeypad onKey={(key) => onText((previous) => applyAmountKey(previous, key, 9))} />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    sources: {
      gap: spacing.s,
      paddingBottom: spacing.s + 4,
    },
    source: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    sourceOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    sourceEmpty: {
      opacity: 0.5,
    },
    sourceFlag: {
      fontSize: 20,
    },
    sourceCode: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    sourceCodeOn: {
      color: colors.text,
    },
    sourceAmount: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    boxOn: {
      borderColor: colors.primary,
    },
    boxLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    boxAmount: {
      marginTop: 2,
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    placeholder: {
      color: colors.muted,
    },
    code: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 2,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceAlt,
    },
    codeFlag: {
      fontSize: 18,
    },
    codeText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    ledger: {
      marginLeft: spacing.m + 4,
      paddingVertical: spacing.s,
    },
    ledgerLine: {
      position: 'absolute',
      left: 3,
      top: 0,
      bottom: 0,
      width: 2,
      backgroundColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      minHeight: 26,
    },
    stepDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    stepLabel: {
      width: 64,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepValue: {
      flexShrink: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    timerText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    error: {
      marginTop: spacing.s,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    keypad: {
      marginTop: spacing.m,
    },
  });
