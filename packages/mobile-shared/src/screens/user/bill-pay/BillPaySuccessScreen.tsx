import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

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

export function BillPaySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const activeCurrency = getActiveCurrency();
  const payoutCurrency = String(params.payoutCurrency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const walletDebitCurrency = String(params.walletDebitCurrency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const amount = Number(params.amount ?? 0);
  const walletDebitAmount = Number(params.walletDebitAmount ?? amount ?? 0);
  const charge = Number(params.charge ?? 0);
  const timeline = normalizeTimeline(params.timeline);
  const transactionReference = String(params.reference ?? params.trx ?? '').trim();
  const statusText = String(params.statusText ?? params.status ?? 'Processing').trim() || 'Processing';

  const details = buildSuccessDetails(
    {
      ...params,
      amount: formatCurrencyAmount(walletDebitAmount, walletDebitCurrency as any),
      charge: formatCurrencyAmount(charge, walletDebitCurrency as any),
      total_amount: formatCurrencyAmount(walletDebitAmount, walletDebitCurrency as any),
      final_amount: formatCurrencyAmount(amount, payoutCurrency as any),
      reference: transactionReference,
      account: params.accountNumber,
      method: params.billerName ?? 'Bangladesh biller',
      transactionType: 'Bill Payment',
      status: statusText,
      created_at: params.created_at,
      note: params.billingMonth ? `Billing month: ${params.billingMonth}` : undefined,
    },
    walletDebitCurrency,
    [
      { label: 'Recipient Gets', value: formatCurrencyAmount(amount, payoutCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(walletDebitAmount, walletDebitCurrency as any) },
      ...(params.fxLabel ? [{ label: 'FX Rate', value: String(params.fxLabel) }] : []),
      ...(params.settlementEta ? [{ label: 'Settlement ETA', value: String(params.settlementEta) }] : []),
      ...(params.customerName ? [{ label: 'Customer Name', value: String(params.customerName) }] : []),
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Bill Pay"
        subtitle="Submitted"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="time-outline" size={60} color={colors.warning} />
        </View>
        <Text style={styles.title}>Bill Payment Submitted</Text>
        <Text style={styles.subtitle}>
          {formatCurrencyAmount(amount, payoutCurrency as any)} is now queued for Bangladesh biller processing.
        </Text>

        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusMeta}>
              <Text style={styles.statusLabel}>Current Status</Text>
              <Text style={styles.statusValue}>{statusText}</Text>
            </View>
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>Manual Processing</Text>
            </View>
          </View>
          <View style={styles.snapshotRow}>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Recipient Gets</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(amount, payoutCurrency as any)}</Text>
            </View>
            <View style={styles.snapshotItem}>
              <Text style={styles.snapshotLabel}>Wallet Debit</Text>
              <Text style={styles.snapshotValue}>{formatCurrencyAmount(walletDebitAmount, walletDebitCurrency as any)}</Text>
            </View>
          </View>
        </Card>

        {timeline.length ? (
          <Card style={styles.timelineCard}>
            <Text style={styles.timelineTitle}>Payment Timeline</Text>
            {timeline.map((step, index) => {
              const state = String(step.state ?? 'todo').toLowerCase();
              const isDone = state === 'done';
              const isActive = state === 'active';
              const dotStyle = isDone
                ? styles.timelineDotDone
                : isActive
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

        <SuccessDetailsCard title="Bill Payment Summary" details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="Track Payments" onPress={() => navigation.navigate('BillPayHistoryScreen')} />
          <Button label="Pay Another" variant="secondary" onPress={() => navigation.navigate('BillPayScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: {
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
      paddingBottom: spacing.xxl,
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.28)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.08)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
    },
    statusCard: {
      width: '100%',
      marginBottom: spacing.s,
    },
    statusRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    statusMeta: { flex: 1 },
    statusLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    statusValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    statusChip: {
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.3)' : 'rgba(245,158,11,0.22)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : 'rgba(245,158,11,0.1)',
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
    },
    statusChipText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.warning,
    },
    snapshotRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    snapshotItem: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 14,
      padding: spacing.s,
      backgroundColor: colors.surfaceAlt,
    },
    snapshotLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: spacing.xs,
    },
    snapshotValue: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    timelineCard: {
      width: '100%',
      marginBottom: spacing.s,
    },
    timelineTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.m,
    },
    timelineRow: { flexDirection: 'row', alignItems: 'stretch' },
    timelineRail: { width: 24, alignItems: 'center' },
    timelineDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      marginTop: 4,
    },
    timelineDotDone: { backgroundColor: colors.success },
    timelineDotActive: { backgroundColor: colors.warning },
    timelineLine: {
      flex: 1,
      width: 2,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      marginTop: 6,
      marginBottom: 4,
    },
    timelineBody: {
      flex: 1,
      paddingBottom: spacing.m,
      marginLeft: spacing.s,
    },
    timelineLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    timelineTime: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    timelineDescription: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
