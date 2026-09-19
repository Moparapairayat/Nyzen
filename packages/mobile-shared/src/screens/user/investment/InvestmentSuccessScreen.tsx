import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { formatShortDate, normalizeInvestmentPosition } from './helpers';

type TimelineStep = {
  code?: string;
  label?: string;
  description?: string;
  at?: string | null;
  state?: string;
};

function normalizeTimeline(raw: unknown): TimelineStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => ({
      code: String(item?.code ?? '').trim(),
      label: String(item?.label ?? '').trim() || 'Update',
      description: String(item?.description ?? '').trim(),
      at: String(item?.at ?? '').trim() || null,
      state: String(item?.state ?? '').trim().toLowerCase() || 'todo',
    }));
}

function formatTimelineTime(value?: string | null) {
  if (!value) return 'Waiting for update';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function InvestmentSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const params = route.params ?? {};
  const investment = normalizeInvestmentPosition((params as any).investment ?? {});
  const transaction = (params as any).transaction ?? {};
  const transactionReference = String(transaction.reference ?? params.reference ?? '').trim();
  const timeline = normalizeTimeline(investment.timeline);
  const walletCurrency = String(investment.walletDebitCurrency ?? activeCurrency).trim().toUpperCase() || activeCurrency;

  const details = buildSuccessDetails(
    {
      ...params,
      amount: investment.walletTotalDebitAmount,
      charge: Number(transaction.fee ?? investment.walletTotalDebitAmount - investment.walletTotalDebitAmount),
      total: investment.walletTotalDebitAmount,
      reference: transactionReference,
      transactionType: 'Investment Activation',
      method: 'Wallet debit',
      status: investment.statusText || 'Active',
      created_at: transaction.created_at,
      note: investment.note ?? params.note,
      newBalance: (params as any)?.wallet?.new_balance,
    },
    walletCurrency,
    [
      { label: 'Product', value: investment.title },
      { label: 'Principal', value: formatCurrencyAmount(investment.principalBdt, 'BDT' as any) },
      { label: 'Projected Profit', value: formatCurrencyAmount(investment.estimatedProfitBdt, 'BDT' as any) },
      { label: 'Projected Value', value: formatCurrencyAmount(investment.estimatedTotalValueBdt, 'BDT' as any) },
      { label: 'Payout Schedule', value: investment.payoutFrequencyLabel },
      { label: 'Maturity', value: formatShortDate(investment.maturityAt) },
      { label: 'FX Rate', value: String((params as any)?.investment?.fx_label ?? '') },
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Investment" subtitle="Activated" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="checkmark-circle" size={60} color={colors.success} />
        </View>
        <Text style={styles.title}>Investment Activated</Text>
        <Text style={styles.subtitle}>
          {formatCurrencyAmount(investment.principalBdt, 'BDT' as any)} is now active inside the selected NyZen portfolio.
        </Text>

        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusMeta}>
              <Text style={styles.statusLabel}>Current Status</Text>
              <Text style={styles.statusValue}>{investment.statusText || 'Active'}</Text>
            </View>
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>{investment.badge || 'Live Portfolio'}</Text>
            </View>
          </View>
          <View style={styles.snapshotRow}>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Wallet Debit</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(investment.walletTotalDebitAmount, walletCurrency as any)}</Text>
            </View>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Projected Value</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(investment.displayEstimatedTotalValue, investment.displayEstimatedTotalValueCurrency as any)}</Text>
            </View>
          </View>
        </Card>

        {investment.canCancel ? (
          <Card style={styles.statusCard}>
            <Text style={styles.timelineTitle}>Cooling-Off Window</Text>
            <Text style={styles.subtitleInline}>
              Cancel within the cooling-off window at no extra charge. Once that window closes, only standard early exit rules will apply.
            </Text>
            <View style={styles.snapshotRow}>
              <View style={styles.snapshotItem}>
                <Text style={styles.snapshotLabel}>Refund Value</Text>
                <Text style={styles.snapshotValue}>{formatCurrencyAmount(investment.cancelRefundAmount, investment.cancelRefundCurrency as any)}</Text>
              </View>
              <View style={styles.snapshotItem}>
                <Text style={styles.snapshotLabel}>Available Until</Text>
                <Text style={styles.snapshotValue}>{formatShortDate(investment.cancelAvailableUntil)}</Text>
              </View>
            </View>
            <View style={styles.snapshotRow}>
              <View style={styles.snapshotItem}>
                <Text style={styles.snapshotLabel}>Cancellation Fee</Text>
                <Text style={styles.snapshotValue}>{formatCurrencyAmount(0, investment.cancelRefundCurrency as any)}</Text>
              </View>
              <View style={styles.snapshotItem}>
                <Text style={styles.snapshotLabel}>Window</Text>
                <Text style={styles.snapshotValue}>{`${investment.coolingOffHours} hours`}</Text>
              </View>
            </View>
            <View style={styles.coolingAction}>
              <Button label="Review Cancellation" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('InvestmentCancelReviewScreen', { reference: investment.reference })} />
            </View>
          </Card>
        ) : null}

        {timeline.length ? (
          <Card style={styles.timelineCard}>
            <Text style={styles.timelineTitle}>Portfolio Timeline</Text>
            {timeline.map((step, index) => {
              const state = String(step.state ?? 'todo').toLowerCase();
              const dotStyle =
                state === 'done'
                  ? styles.timelineDotDone
                  : state === 'active'
                    ? styles.timelineDotActive
                    : styles.timelineDot;

              return (
                <View key={`${step.code ?? step.label}-${index}`} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View style={[styles.timelineDot, dotStyle]} />
                    {index < timeline.length - 1 ? <View style={styles.timelineLine} /> : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text style={styles.timelineLabel}>{step.label}</Text>
                    <Text style={styles.timelineTime}>{formatTimelineTime(step.at)}</Text>
                    {step.description ? <Text style={styles.timelineDescription}>{step.description}</Text> : null}
                  </View>
                </View>
              );
            })}
          </Card>
        ) : null}

        <SuccessDetailsCard title="Investment Summary" details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="View Investment" onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: investment.reference })} />
          <Button label="Portfolio Overview" variant="secondary" onPress={() => navigation.navigate('InvestmentOverviewScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: spacing.l, alignItems: 'center', justifyContent: 'flex-start', paddingBottom: spacing.xxl },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(34,197,94,0.24)' : 'rgba(22,163,74,0.16)',
      backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : 'rgba(22,163,74,0.1)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: { fontFamily: fonts.bold, fontSize: 18, color: colors.text, marginBottom: spacing.s },
    subtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.body, textAlign: 'center', marginBottom: spacing.l },
    subtitleInline: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    statusCard: { width: '100%', marginBottom: spacing.s },
    statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s },
    statusMeta: { flex: 1 },
    statusLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    statusValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    statusChip: {
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(34,197,94,0.28)' : 'rgba(22,163,74,0.2)',
      backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : 'rgba(22,163,74,0.1)',
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
    },
    statusChipText: { fontFamily: fonts.bold, fontSize: 11, color: colors.success },
    snapshotRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    snapshotItem: { flex: 1, borderWidth: 1, borderColor: colors.borderLight, borderRadius: 14, padding: spacing.s, backgroundColor: colors.surfaceAlt },
    snapshotLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    snapshotValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    coolingAction: { marginTop: spacing.m, alignItems: 'flex-start' },
    timelineCard: { width: '100%', marginBottom: spacing.s },
    timelineTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.m },
    timelineRow: { flexDirection: 'row', alignItems: 'stretch' },
    timelineRail: { width: 24, alignItems: 'center' },
    timelineDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: isDark ? colors.border : colors.borderLight, marginTop: 4 },
    timelineDotDone: { backgroundColor: colors.success },
    timelineDotActive: { backgroundColor: colors.primary },
    timelineLine: { flex: 1, width: 2, backgroundColor: isDark ? colors.border : colors.borderLight, marginTop: 6, marginBottom: 4 },
    timelineBody: { flex: 1, paddingBottom: spacing.m, marginLeft: spacing.s },
    timelineLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    timelineTime: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    timelineDescription: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
