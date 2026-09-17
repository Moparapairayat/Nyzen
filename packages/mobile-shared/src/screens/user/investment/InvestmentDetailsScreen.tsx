import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, EmptyState, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { formatDateTime, formatShortDate, normalizeInvestmentPosition, toneFromStatus } from './helpers';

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

export function InvestmentDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const reference = String(route.params?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['investment-details', reference],
    queryFn: () => userService.getInvestmentDetails(reference),
    enabled: Boolean(reference),
  });

  const payload = detailsQuery.data ?? {};
  const investment = normalizeInvestmentPosition(payload.investment ?? route.params?.investment ?? {});
  const summary = payload.summary ?? {};
  const timeline = normalizeTimeline(investment.timeline);
  const tone = toneFromStatus(investment.status);
  const errorText = detailsQuery.isError
    ? extractApiErrorMessage(detailsQuery.error, 'Failed to load investment details.')
    : null;

  const statusStyle =
    tone === 'success'
      ? styles.statusSuccess
      : tone === 'active'
        ? styles.statusActive
        : styles.statusNeutral;
  const heroLabel =
    investment.status === 'redeemed'
      ? 'Wallet Credit Returned'
      : investment.status === 'cancelled'
        ? 'Refund Returned'
        : 'Projected Portfolio Value';
  const heroValue =
    investment.status === 'redeemed'
      ? formatCurrencyAmount(investment.estimatedExitPayoutWallet, investment.estimatedExitPayoutWalletCurrency as any)
      : investment.status === 'cancelled'
        ? formatCurrencyAmount(investment.cancelRefundAmount, investment.cancelRefundCurrency as any)
        : formatCurrencyAmount(investment.displayEstimatedTotalValue, investment.displayEstimatedTotalValueCurrency as any);
  const heroSubtitle =
    investment.status === 'redeemed'
      ? 'This position was closed early and the net principal was credited back to your wallet.'
      : investment.status === 'cancelled'
        ? 'This position was cancelled during cooling-off and the full wallet debit was returned to your balance.'
        : investment.title;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Investment Details" subtitle="Track performance and scheduled returns" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Loading investment details...</Text>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {investment.reference ? (
          <>
            <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
              <View style={styles.heroHeader}>
                <View style={styles.heroTitleWrap}>
                  <Text style={styles.heroLabel}>{heroLabel}</Text>
                  <Text style={styles.heroValue}>{heroValue}</Text>
                  <Text style={styles.heroSubtitle}>{heroSubtitle}</Text>
                </View>
                <View style={[styles.statusChip, statusStyle]}>
                  <Text style={styles.statusChipText}>{investment.statusText}</Text>
                </View>
              </View>
              <View style={styles.heroStats}>
                <View style={styles.heroStatBox}>
                  <Text style={styles.heroStatLabel}>
                    {investment.status === 'redeemed'
                      ? 'Original Principal'
                      : investment.status === 'cancelled'
                        ? 'Original Debit'
                        : 'Principal'}
                  </Text>
                  <Text style={styles.heroStatValue}>
                    {investment.status === 'cancelled'
                      ? formatCurrencyAmount(investment.walletTotalDebitAmount, investment.walletDebitCurrency as any)
                      : formatCurrencyAmount(investment.principalBdt, 'BDT' as any)}
                  </Text>
                </View>
                <View style={styles.heroStatBox}>
                  <Text style={styles.heroStatLabel}>
                    {investment.status === 'redeemed'
                      ? 'Exit Fee'
                      : investment.status === 'cancelled'
                        ? 'Cancelled On'
                        : 'Profit Paid'}
                  </Text>
                  <Text style={styles.heroStatValue}>
                    {investment.status === 'redeemed'
                      ? formatCurrencyAmount(investment.earlyExitFeeBdt, 'BDT' as any)
                      : investment.status === 'cancelled'
                        ? formatShortDate(investment.cancelledAt)
                      : formatCurrencyAmount(investment.displayProfitPaid, investment.displayProfitPaidCurrency as any)}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            {investment.status === 'active' ? (
              investment.canCancel ? (
                <Card>
                  <Text style={styles.sectionTitle}>Cooling-Off Cancellation</Text>
                  <Text style={styles.helperText}>
                    This position is still inside the cooling-off window. NyZen can reverse the original wallet debit at no extra charge.
                  </Text>
                  <ListItem title="Full Refund" right={formatCurrencyAmount(investment.cancelRefundAmount, investment.cancelRefundCurrency as any)} />
                  <ListItem title="Cancellation Fee" right={formatCurrencyAmount(0, investment.cancelRefundCurrency as any)} />
                  <ListItem title="Available Until" right={formatDateTime(investment.cancelAvailableUntil)} />
                  <ListItem title="Window" right={`${investment.coolingOffHours} hours`} />
                  <Button label="Review Cancellation" onPress={() => navigation.navigate('InvestmentCancelReviewScreen', { reference: investment.reference })} />
                </Card>
              ) : (
                investment.cancelReason ? (
                  <Card>
                    <Text style={styles.sectionTitle}>Cooling-Off Window</Text>
                    <Text style={styles.helperText}>{investment.cancelReason}</Text>
                    {investment.cancelAvailableUntil ? <ListItem title="Window Closed On" right={formatDateTime(investment.cancelAvailableUntil)} /> : null}
                  </Card>
                ) : null
              )
            ) : null}

            {investment.status === 'active' ? (
              investment.canRedeem ? (
                <Card>
                  <Text style={styles.sectionTitle}>Early Exit</Text>
                  <Text style={styles.helperText}>
                    Close this investment before maturity. NyZen will return the principal after the early exit fee, and unpaid future profit will be forfeited.
                  </Text>
                  <ListItem title="Estimated Wallet Credit" right={formatCurrencyAmount(investment.estimatedExitPayoutWallet, investment.estimatedExitPayoutWalletCurrency as any)} />
                  <ListItem title="Early Exit Fee" right={formatCurrencyAmount(investment.earlyExitFeeBdt, 'BDT' as any)} />
                  <ListItem title="Future Profit Forfeited" right={formatCurrencyAmount(investment.forfeitedProfitBdt, 'BDT' as any)} />
                  <Button label="Review Early Exit" onPress={() => navigation.navigate('InvestmentRedeemReviewScreen', { reference: investment.reference })} />
                </Card>
              ) : (
                <Card>
                  <Text style={styles.sectionTitle}>Early Exit Locked</Text>
                  <Text style={styles.helperText}>{investment.redeemReason || 'This position cannot be closed early right now.'}</Text>
                  {investment.redeemAvailableAt ? <ListItem title="Available On" right={formatShortDate(investment.redeemAvailableAt)} /> : null}
                  {investment.minimumHoldingDays ? <ListItem title="Minimum Holding Period" right={`${investment.minimumHoldingDays} days`} /> : null}
                </Card>
              )
            ) : null}

            {investment.status === 'redeemed' ? (
              <Card>
                <Text style={styles.sectionTitle}>Early Exit Summary</Text>
                <ListItem title="Net Wallet Credit" right={formatCurrencyAmount(investment.estimatedExitPayoutWallet, investment.estimatedExitPayoutWalletCurrency as any)} />
                <ListItem title="Early Exit Fee" right={formatCurrencyAmount(investment.earlyExitFeeBdt, 'BDT' as any)} />
                <ListItem title="Future Profit Forfeited" right={formatCurrencyAmount(investment.forfeitedProfitBdt, 'BDT' as any)} />
                <ListItem title="Closed On" right={formatDateTime(investment.redeemedAt)} />
              </Card>
            ) : null}

            {investment.status === 'cancelled' ? (
              <Card>
                <Text style={styles.sectionTitle}>Cooling-Off Refund Summary</Text>
                <ListItem title="Refund Returned" right={formatCurrencyAmount(investment.cancelRefundAmount, investment.cancelRefundCurrency as any)} />
                <ListItem title="Original Wallet Debit" right={formatCurrencyAmount(investment.walletTotalDebitAmount, investment.walletDebitCurrency as any)} />
                <ListItem title="Cancelled On" right={formatDateTime(investment.cancelledAt)} />
              </Card>
            ) : null}

            <Card>
              <Text style={styles.sectionTitle}>Portfolio Snapshot</Text>
              <ListItem title="Investment Reference" right={investment.reference} />
              <ListItem title="Payout Schedule" right={investment.payoutFrequencyLabel} />
              <ListItem title="Expected APY" right={`${investment.expectedApy.toFixed(2)}%`} />
              <ListItem title="Wallet Debit" right={formatCurrencyAmount(investment.walletTotalDebitAmount, investment.walletDebitCurrency as any)} />
              <ListItem title="Projected Profit" right={formatCurrencyAmount(investment.estimatedProfitBdt, 'BDT' as any)} />
              <ListItem title="Remaining Profit" right={formatCurrencyAmount(investment.remainingProfitBdt, 'BDT' as any)} />
              <ListItem title="Next Profit Event" right={formatShortDate(investment.nextPayoutAt ?? investment.maturityAt)} />
              <ListItem title="Maturity Date" right={formatShortDate(investment.maturityAt)} />
              <ListItem title="Started At" right={formatDateTime(investment.startedAt)} />
              {investment.capitalProtection ? <ListItem title="Structure" right={investment.capitalProtection} /> : null}
              {investment.note ? <ListItem title="Note" right={investment.note} /> : null}
            </Card>

            {timeline.length ? (
              <Card>
                <Text style={styles.sectionTitle}>Lifecycle Timeline</Text>
                {timeline.map((step, index) => {
                  const state = String(step.state ?? 'todo').toLowerCase();
                  const dotStyle = state === 'done' ? styles.timelineDotDone : state === 'active' ? styles.timelineDotActive : styles.timelineDot;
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

            <Card>
              <Text style={styles.sectionTitle}>Portfolio Activity</Text>
              {Array.isArray(investment.activity) && investment.activity.length ? (
                investment.activity.map((item) => (
                  <ListItem
                    key={`${item.id}-${item.reference}`}
                    title={item.title}
                    subtitle={`${item.subtitle || item.statusText} - ${item.occurredAtDiff ?? formatDateTime(item.occurredAt)}`}
                    right={formatCurrencyAmount(item.displayAmount, item.displayCurrency as any)}
                  />
                ))
              ) : (
                <EmptyState title="No activity yet" subtitle="Subscription, monthly payouts, and maturity events will appear here." />
              )}
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Portfolio Summary</Text>
              <View style={styles.summaryRow}>
                <View style={styles.summaryBox}>
                  <Text style={styles.summaryLabel}>Active Positions</Text>
                  <Text style={styles.summaryValue}>{Number(summary.active_count ?? 0)}</Text>
                </View>
                <View style={styles.summaryBox}>
                  <Text style={styles.summaryLabel}>Profit Paid</Text>
                  <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(summary.profit_paid_wallet ?? 0), activeCurrency)}</Text>
                </View>
              </View>
            </Card>

            <View style={styles.actionRow}>
              <Button label="Investment History" onPress={() => navigation.navigate('InvestmentHistoryScreen')} />
              <Button label="Invest More" variant="secondary" onPress={() => navigation.navigate('InvestmentScreen')} />
            </View>
          </>
        ) : !detailsQuery.isLoading && !errorText ? (
          <Card>
            <EmptyState title="Investment not found" subtitle="The requested investment could not be loaded." />
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    heroTitleWrap: { flex: 1 },
    heroLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: 0.4 },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.86)' },
    statusChip: { borderRadius: 999, paddingHorizontal: spacing.s, paddingVertical: 6, borderWidth: 1 },
    statusChipText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    statusSuccess: { backgroundColor: 'rgba(34,197,94,0.18)', borderColor: 'rgba(34,197,94,0.26)' },
    statusActive: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.2)' },
    statusNeutral: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.18)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStatBox: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body, marginBottom: spacing.s },
    loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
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
    summaryRow: { flexDirection: 'row', gap: spacing.s },
    summaryBox: { flex: 1, borderWidth: 1, borderColor: colors.borderLight, borderRadius: 14, padding: spacing.s, backgroundColor: colors.surfaceAlt },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    summaryValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    actionRow: { gap: spacing.s, marginTop: spacing.m },
  });
