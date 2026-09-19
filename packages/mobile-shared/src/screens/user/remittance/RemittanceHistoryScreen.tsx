import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

type RemittanceItem = Record<string, any>;

function statusTone(status: string, colors: any) {
  const normalized = status.trim().toLowerCase();
  if (normalized.includes('fail') || normalized.includes('reject')) {
    return { text: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
  }
  if (normalized.includes('pending') || normalized.includes('review') || normalized.includes('process')) {
    return { text: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
  }
  return { text: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
}

export function RemittanceHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED'>('ALL');
  const activeCurrency = getActiveCurrency();

  const historyQuery = useQuery({
    queryKey: ['remittance-history'],
    queryFn: () => userService.getRemittanceHistory(),
    staleTime: 20_000,
  });

  const allTransfers = useMemo<RemittanceItem[]>(
    () => (Array.isArray(historyQuery.data?.remittances) ? historyQuery.data.remittances : []),
    [historyQuery.data?.remittances],
  );

  const counts = useMemo(() => {
    return allTransfers.reduce(
      (acc, item) => {
        const normalized = String(item.status ?? '').toLowerCase();
        acc.total += 1;
        if (normalized.includes('pending') || normalized.includes('review') || normalized.includes('process')) acc.pending += 1;
        else if (normalized.includes('fail') || normalized.includes('reject')) acc.failed += 1;
        else acc.completed += 1;
        return acc;
      },
      { total: 0, pending: 0, completed: 0, failed: 0 },
    );
  }, [allTransfers]);

  const transfers = useMemo(() => {
    if (statusFilter === 'ALL') return allTransfers;

    return allTransfers.filter((item) => {
      const normalized = String(item.status ?? '').toLowerCase();
      if (statusFilter === 'PENDING') return normalized.includes('pending') || normalized.includes('review') || normalized.includes('process');
      if (statusFilter === 'FAILED') return normalized.includes('fail') || normalized.includes('reject');
      return normalized.includes('success') || normalized.includes('complete');
    });
  }, [allTransfers, statusFilter]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Remittance History"
        subtitle="Processing and delivery updates"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Status Overview</Text>
          <View style={styles.overviewRow}>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Total</Text>
              <Text style={styles.overviewValue}>{counts.total}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Pending</Text>
              <Text style={[styles.overviewValue, { color: colors.warning }]}>{counts.pending}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Completed</Text>
              <Text style={[styles.overviewValue, { color: colors.success }]}>{counts.completed}</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewLabel}>Failed</Text>
              <Text style={[styles.overviewValue, { color: colors.danger }]}>{counts.failed}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Filter</Text>
          <View style={styles.filterRow}>
            {[
              { key: 'ALL', label: 'All' },
              { key: 'PENDING', label: 'Pending' },
              { key: 'COMPLETED', label: 'Completed' },
              { key: 'FAILED', label: 'Failed' },
            ].map((item) => (
              <Chip
                key={item.key}
                label={item.label}
                selected={statusFilter === item.key}
                onPress={() => setStatusFilter(item.key as typeof statusFilter)}
              />
            ))}
          </View>
        </Card>

        {historyQuery.isLoading ? <Text style={styles.helperText}>Loading remittance history...</Text> : null}
        {!historyQuery.isLoading && transfers.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No remittance activity yet</Text>
            <Text style={styles.emptyText}>Submitted remittance requests will appear here with corridor and processing updates.</Text>
          </Card>
        ) : null}

        {transfers.map((transfer) => {
          const tone = statusTone(String(transfer.status_text ?? transfer.status ?? ''), colors);
          const timeline = normalizeBankTransferTimeline(transfer.timeline);
          const activeStep =
            timeline.find((step) => String(step.state ?? '').toLowerCase() === 'active') ??
            timeline.find((step) => String(step.state ?? '').toLowerCase() === 'done') ??
            null;
          const sourceCurrency = String(transfer.source_currency ?? transfer.currency ?? activeCurrency).toUpperCase();
          const payoutCurrency = String(transfer.payout_currency ?? transfer.currency ?? activeCurrency).toUpperCase();

          return (
            <Pressable
              key={String(transfer.reference ?? transfer.id)}
              onPress={() =>
                navigation.navigate('RemittanceTransactionDetailsScreen', {
                  reference: transfer.reference ?? transfer.id,
                  remittance: transfer,
                  currency: sourceCurrency,
                  payoutCurrency,
                })
              }
            >
              <Card style={styles.transferCard}>
                <View style={styles.transferHeader}>
                  <View style={styles.transferHeaderLeft}>
                    <Text style={styles.transferBank}>{transfer.corridor_country ?? transfer.country ?? 'Remittance Corridor'}</Text>
                    <Text style={styles.transferSubtitle}>
                      {transfer.recipient_name ?? 'Recipient'} | {transfer.delivery_method_label ?? transfer.delivery_method ?? 'Manual payout'}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.statusChipText, { color: tone.text }]}>
                      {transfer.status_text ?? transfer.status ?? 'Pending Review'}
                    </Text>
                  </View>
                </View>

                <View style={styles.amountRow}>
                  <Text style={styles.amountText}>
                    {formatCurrencyAmount(
                      transfer.source_total_debit ?? transfer.total_amount ?? transfer.amount ?? 0,
                      sourceCurrency as any,
                    )}
                  </Text>
                  <Text style={styles.metaText}>{transfer.created_at_diff ?? 'Recent'}</Text>
                </View>

                <View style={styles.infoRow}>
                  <AppIcon ionicon="arrow-forward-outline" size={14} color={colors.body} />
                  <Text style={styles.infoText}>
                    Recipient gets {formatCurrencyAmount(transfer.recipient_gets ?? transfer.payout_amount ?? transfer.amount ?? 0, payoutCurrency as any)}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <AppIcon ionicon="time-outline" size={14} color={colors.body} />
                  <Text style={styles.infoText}>
                    {activeStep?.label ?? 'Submitted'}{activeStep?.description ? ` | ${activeStep.description}` : ''}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <AppIcon ionicon="swap-horizontal-outline" size={14} color={colors.body} />
                  <Text style={styles.infoText}>{transfer.fx_label ?? transfer.settlement_eta ?? 'Manual remittance queue'}</Text>
                </View>

                <Text style={styles.referenceText}>Ref: {transfer.reference}</Text>
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    overviewRow: { flexDirection: 'row', gap: spacing.s },
    overviewItem: {
      flex: 1,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderRadius: 14,
      padding: spacing.s,
    },
    overviewLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    overviewValue: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap' },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, paddingHorizontal: spacing.xs },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    transferCard: { marginBottom: spacing.s },
    transferHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    transferHeaderLeft: { flex: 1 },
    transferBank: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    transferSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    statusChip: { borderRadius: 999, paddingHorizontal: spacing.s, paddingVertical: 6 },
    statusChipText: { fontFamily: fonts.bold, fontSize: 11 },
    amountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.m },
    amountText: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    metaText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    referenceText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
  });
