import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount, type CurrencyCode } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';

type StatementSummaryProps = {
  periodLabel: string;
  /** "1 Sept 2026 – 30 Sept 2026", for a month. */
  periodDates: string;
  currency: CurrencyCode;
  loading: boolean;
  opening: number;
  closing: number;
  moneyIn: number;
  moneyOut: number;
  net: number;
  count: number;
};

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

/** The period at a glance: where it started and ended, and how much came in and went out. */
export function StatementSummary(props: StatementSummaryProps) {
  const { colors, styles } = useStyles();
  const { currency, moneyIn, moneyOut, net, count } = props;
  const inShare = moneyIn + moneyOut > 0 ? moneyIn / (moneyIn + moneyOut) : 0.5;

  return (
    <View style={styles.summary}>
      <View style={styles.summaryHead}>
        <View style={styles.summaryTitleWrap}>
          <Text style={styles.summaryTitle} numberOfLines={1}>
            {props.periodLabel}
          </Text>
          {props.periodDates ? <Text style={styles.summaryDates}>{props.periodDates}</Text> : null}
        </View>
        <View style={styles.currencyTag}>
          <Text style={styles.currencyTagText}>{String(currency)}</Text>
        </View>
      </View>

      {props.loading ? (
        <View style={styles.summaryLoading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <>
          <View style={styles.balances}>
            <View style={styles.balanceSide}>
              <Text style={styles.balanceLabel}>Opening</Text>
              <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(props.opening, currency)}
              </Text>
            </View>
            <View style={styles.balanceArrow}>
              <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
            </View>
            <View style={[styles.balanceSide, styles.balanceEnd]}>
              <Text style={styles.balanceLabel}>Closing</Text>
              <Text style={[styles.balanceValue, styles.balanceClosing]} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(props.closing, currency)}
              </Text>
            </View>
          </View>

          <View style={styles.ratio}>
            <View style={[styles.ratioIn, { flex: Math.max(inShare, 0.02) }]} />
            <View style={[styles.ratioOut, { flex: Math.max(1 - inShare, 0.02) }]} />
          </View>

          <View style={styles.figures}>
            <View style={styles.figure}>
              <View style={styles.figureHead}>
                <View style={[styles.legend, { backgroundColor: colors.success }]} />
                <Text style={styles.figureLabel}>Money in</Text>
              </View>
              <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(moneyIn, currency)}
              </Text>
            </View>
            <View style={styles.figure}>
              <View style={styles.figureHead}>
                <View style={[styles.legend, { backgroundColor: colors.text }]} />
                <Text style={styles.figureLabel}>Money out</Text>
              </View>
              <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(moneyOut, currency)}
              </Text>
            </View>
            <View style={[styles.figure, styles.figureEnd]}>
              <Text style={styles.figureLabel}>Net</Text>
              <Text
                style={[styles.figureValue, { color: net >= 0 ? colors.success : colors.danger }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {net > 0 ? '+' : net < 0 ? '−' : ''}
                {formatCurrencyAmount(Math.abs(net), currency)}
              </Text>
            </View>
          </View>
          <Text style={styles.countText}>
            {count} {count === 1 ? 'transaction' : 'transactions'}
          </Text>
        </>
      )}
    </View>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    summary: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryHead: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    summaryTitleWrap: {
      flex: 1,
    },
    summaryTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    summaryDates: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    currencyTag: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    currencyTagText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    summaryLoading: {
      height: 150,
      alignItems: 'center',
      justifyContent: 'center',
    },
    balances: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    balanceSide: {
      flex: 1,
    },
    balanceEnd: {
      alignItems: 'flex-end',
    },
    balanceLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceValue: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    balanceClosing: {
      fontSize: 24,
      color: colors.text,
    },
    balanceArrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    ratio: {
      marginTop: spacing.m,
      height: 6,
      flexDirection: 'row',
      gap: 3,
    },
    ratioIn: {
      borderRadius: 3,
      backgroundColor: colors.success,
    },
    ratioOut: {
      borderRadius: 3,
      backgroundColor: colors.text,
      opacity: isDark ? 0.7 : 0.85,
    },
    figures: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      gap: spacing.s,
    },
    figure: {
      flex: 1,
    },
    figureEnd: {
      alignItems: 'flex-end',
    },
    figureHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    legend: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    figureLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    figureValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    countText: {
      marginTop: spacing.s + 4,
      paddingTop: spacing.s + 2,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
