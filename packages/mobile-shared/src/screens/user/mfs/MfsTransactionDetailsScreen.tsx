import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

function fallbackTimeline(mfs: Record<string, any>, params: Record<string, any>) {
  return [
    {
      code: 'submitted',
      label: 'Submitted',
      description: 'NyZen received and secured your MFS transfer request.',
      at: mfs.created_at ?? params.created_at ?? null,
      state: 'done',
    },
    {
      code: 'validation',
      label: 'Recipient Validation',
      description: 'Recipient wallet and service details are being validated.',
      at: null,
      state: String(mfs.status ?? '').toLowerCase().includes('fail') ? 'failed' : 'active',
    },
    {
      code: 'processing',
      label: 'Wallet Processing',
      description: 'The selected MFS operations channel will process the submitted transfer.',
      at: null,
      state: 'todo',
    },
    {
      code: 'completed',
      label: 'Completed',
      description: mfs.settlement_eta ?? 'The wallet provider will confirm settlement after processing.',
      at: null,
      state: 'todo',
    },
  ];
}

export function MfsTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.id ?? params.mfs?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['mfs-details', reference],
    queryFn: () => userService.getMfsDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const mfs = useMemo(
    () =>
      detailsQuery.data?.mfs && typeof detailsQuery.data.mfs === 'object'
        ? detailsQuery.data.mfs
        : (params.mfs ?? {}),
    [detailsQuery.data?.mfs, params.mfs],
  );

  const activeCurrency =
    String(mfs.source_currency ?? mfs.currency ?? params.currency ?? getActiveCurrency()).toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(mfs.payout_currency ?? params.payoutCurrency ?? 'BDT').toUpperCase() || 'BDT';
  const tone = useMemo(() => {
    const normalized = String(mfs.status ?? mfs.status_text ?? '').toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject')) {
      return { icon: 'close-circle-outline' as const, color: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
    }
    if (normalized.includes('pending') || normalized.includes('review')) {
      return { icon: 'time-outline' as const, color: colors.primary, bg: 'rgba(20, 195, 171, 0.12)' };
    }
    if (normalized.includes('process')) {
      return { icon: 'sync-outline' as const, color: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
    }
    return { icon: 'checkmark-circle-outline' as const, color: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
  }, [colors.danger, colors.primary, colors.success, colors.warning, mfs.status, mfs.status_text]);

  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(mfs.timeline);
    return normalized.length ? normalized : fallbackTimeline(mfs, params);
  }, [mfs, params]);

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: mfs.source_amount ?? mfs.amount,
          charge: mfs.source_fee ?? mfs.fee ?? mfs.charge,
          total: mfs.source_total_debit ?? mfs.total_amount,
          transactionType: 'MFS Transfer',
          transaction_id: mfs.reference ?? reference,
          method: 'Personal Wallet Transfer',
          bank: mfs.provider_name ?? mfs.provider ?? mfs.provider_code,
          account: mfs.masked_account_number ?? mfs.account_number,
          reference: mfs.reference ?? reference,
          note: mfs.purpose ? `Purpose: ${mfs.purpose}` : undefined,
          status: mfs.status_text ?? mfs.status ?? 'Pending Review',
          date: mfs.created_at,
        },
        activeCurrency,
        [
          { label: 'Provider', value: String(mfs.provider_name ?? mfs.provider ?? '').trim() },
          { label: 'Recipient Name', value: String(mfs.recipient_name ?? '').trim() },
          {
            label: 'Recipient Gets',
            value: formatCurrencyAmount(
              Number(mfs.recipient_gets ?? mfs.payout_amount ?? mfs.amount ?? 0),
              payoutCurrency as any,
            ),
          },
          {
            label: 'Wallet Debit',
            value: formatCurrencyAmount(
              Number(mfs.source_total_debit ?? mfs.total_amount ?? mfs.amount ?? 0),
              activeCurrency as any,
            ),
          },
          ...(mfs.fx_label ? [{ label: 'FX Rate', value: String(mfs.fx_label) }] : []),
          ...(mfs.settlement_eta ? [{ label: 'Settlement ETA', value: String(mfs.settlement_eta) }] : []),
        ],
      ),
    [activeCurrency, mfs, payoutCurrency, reference],
  );

  const providerName = String(mfs.provider_name ?? mfs.provider ?? 'MFS Provider').trim();
  const recipientName = String(mfs.recipient_name ?? '').trim();
  const statusNote = String(mfs.last_status_note ?? '').trim();
  const statusUpdatedAt = String(mfs.last_status_update_at ?? '').trim();
  const referenceValue = String(mfs.reference ?? reference).trim();

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="MFS Details"
        subtitle={String(mfs.status_text ?? 'Pending Review').trim()}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !mfs.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading MFS transfer details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !mfs.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load MFS transfer details.')}</Text>
          </View>
        ) : null}

        {referenceValue ? (
          <>
            <View style={[styles.statusHero, { backgroundColor: tone.bg }]}>
              <AppIcon ionicon={tone.icon} size={22} color={tone.color} />
              <View style={styles.statusHeroBody}>
                <Text style={styles.statusHeroTitle}>{mfs.status_text ?? 'Pending Review'}</Text>
                <Text style={styles.statusHeroText}>
                  {providerName}
                  {recipientName ? ` | ${recipientName}` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.summaryGrid}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Recipient Gets</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(
                    Number(mfs.recipient_gets ?? mfs.payout_amount ?? mfs.amount ?? 0),
                    payoutCurrency as any,
                  )}
                </Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(
                    Number(mfs.source_total_debit ?? mfs.total_amount ?? mfs.amount ?? 0),
                    activeCurrency as any,
                  )}
                </Text>
              </View>
            </View>

            {statusNote ? (
              <View style={styles.noteCard}>
                <Text style={styles.noteTitle}>Operational Update</Text>
                <Text style={styles.noteText}>{statusNote}</Text>
                {statusUpdatedAt ? <Text style={styles.noteTime}>{new Date(statusUpdatedAt).toLocaleString()}</Text> : null}
              </View>
            ) : null}

            <BankTransferTimelineCard title="Transfer Timeline" steps={timeline} />
            <SuccessDetailsCard details={details} />
            <ReceiptActions details={details} transactionReference={referenceValue} />

            <View style={styles.actionRow}>
              <Button
                label="Repeat Transfer"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('MfsScreen', {
                    prefillTransfer: {
                      provider_id: mfs.provider_id,
                      provider_name: mfs.provider_name,
                      account_number: mfs.account_number,
                      recipient_name: mfs.recipient_name,
                      purpose: mfs.purpose,
                      amount: mfs.recipient_gets ?? mfs.payout_amount,
                    },
                  })
                }
              />
              <Button label="Back to History" variant="secondary" onPress={() => navigation.navigate('MfsHistoryScreen')} />
              <Button label="New Transfer" onPress={() => navigation.navigate('MfsScreen')} />
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: spacing.l, paddingBottom: spacing.xxl },
    centerState: { alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.xxl },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, textAlign: 'center' },
    statusHero: {
      width: '100%',
      borderRadius: 18,
      padding: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    statusHeroBody: { flex: 1 },
    statusHeroTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.xs },
    statusHeroText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    summaryGrid: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.m },
    summaryCard: {
      flex: 1,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    summaryValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    noteCard: {
      borderRadius: 16,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.24)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
      marginBottom: spacing.m,
    },
    noteTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    noteText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    noteTime: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted, marginTop: spacing.s },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
