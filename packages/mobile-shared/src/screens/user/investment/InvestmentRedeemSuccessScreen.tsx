import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { formatDateTime, normalizeInvestmentPosition } from './helpers';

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

export function InvestmentRedeemSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const params = route.params ?? {};
  const investment = normalizeInvestmentPosition((params as any).investment ?? {});
  const redemption = (params as any).redemption ?? {};
  const transaction = (params as any).transaction ?? {};
  const transactionReference = String(transaction.reference ?? investment.redeemedTransactionReference ?? '').trim();
  const walletCurrency = String(redemption.wallet_credit_currency ?? investment.estimatedExitPayoutWalletCurrency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const timeline = normalizeTimeline(investment.timeline);

  const details = buildSuccessDetails(
    {
      ...params,
      amount: Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0),
      charge: Number(redemption.exit_fee_wallet_amount ?? 0),
      total: Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0),
      reference: transactionReference,
      transactionType: 'Investment Early Exit',
      method: 'Wallet credit',
      status: investment.statusText || 'Redeemed',
      created_at: transaction.created_at,
      note: params.note,
      newBalance: (params as any)?.wallet?.new_balance,
    },
    walletCurrency,
    [
      { label: 'Product', value: investment.title },
      { label: 'Original Principal', value: formatCurrencyAmount(investment.principalBdt, 'BDT' as any) },
      { label: 'Net Credit', value: formatCurrencyAmount(Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0), walletCurrency as any) },
      { label: 'Exit Fee', value: formatCurrencyAmount(Number(redemption.exit_fee_bdt ?? investment.earlyExitFeeBdt ?? 0), 'BDT' as any) },
      { label: 'Future Profit Forfeited', value: formatCurrencyAmount(Number(redemption.forfeited_profit_bdt ?? investment.forfeitedProfitBdt ?? 0), 'BDT' as any) },
      { label: 'Closed On', value: formatDateTime(investment.redeemedAt) },
      { label: 'FX Rate', value: String(redemption.fx_label ?? '') },
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Investment Closed" subtitle="Early exit completed" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroLabel}>Early Exit Completed</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0), walletCurrency as any)}
              </Text>
              <Text style={styles.heroSubtitle}>
                Net credit returned to your wallet after the early-exit fee was applied.
              </Text>
            </View>
            <View style={styles.heroIconWrap}>
              <AppIcon ionicon="checkmark-circle" size={44} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Exit Fee</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(Number(redemption.exit_fee_bdt ?? investment.earlyExitFeeBdt ?? 0), 'BDT' as any)}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Closed On</Text>
              <Text style={styles.heroStatValue}>{formatDateTime(investment.redeemedAt)}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusMeta}>
              <Text style={styles.statusLabel}>Current Status</Text>
              <Text style={styles.statusValue}>{investment.statusText || 'Redeemed'}</Text>
            </View>
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>Closed Early</Text>
            </View>
          </View>
          <View style={styles.snapshotRow}>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Wallet Credit</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(Number(redemption.wallet_credit_amount ?? investment.estimatedExitPayoutWallet ?? 0), walletCurrency as any)}</Text>
            </View>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Exit Fee</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(Number(redemption.exit_fee_bdt ?? investment.earlyExitFeeBdt ?? 0), 'BDT' as any)}</Text>
            </View>
          </View>
        </Card>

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

        <SuccessDetailsCard title="Exit Summary" details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="View Investment" onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: investment.reference })} />
          <Button label="Investment History" variant="secondary" onPress={() => navigation.navigate('InvestmentHistoryScreen')} />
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
    heroCard: { width: '100%', borderRadius: 24, padding: spacing.l, marginBottom: spacing.m },
    heroHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.s },
    heroCopy: { flex: 1 },
    heroLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.78)', textTransform: 'uppercase', letterSpacing: 0.4 },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.88)' },
    heroIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      backgroundColor: 'rgba(255,255,255,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStatBox: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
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
