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
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from './BankTransferTimelineCard';

function fallbackTimeline(transfer: Record<string, any>, params: Record<string, any>) {
  return [
    {
      code: 'submitted',
      label: 'Submitted',
      description: 'Your transfer request was created and queued for review.',
      at: transfer.created_at ?? params.created_at ?? null,
      state: 'done',
    },
    {
      code: 'manual_review',
      label: 'Manual Review',
      description: 'NyZen operations will validate the payout details.',
      at: null,
      state: String(transfer.status ?? '').toLowerCase().includes('fail') ? 'failed' : 'active',
    },
    {
      code: 'bank_processing',
      label: 'Bank Processing',
      description: 'The payout will be released to the destination bank after approval.',
      at: null,
      state: 'todo',
    },
    {
      code: 'completed',
      label: 'Completed',
      description: 'The beneficiary bank credits the funds.',
      at: null,
      state: 'todo',
    },
  ];
}

export function BankTransferTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.id ?? params.transfer?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['bank-transfer-details', reference],
    queryFn: () => userService.getBankTransferDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const transfer = useMemo(
    () =>
      detailsQuery.data?.transfer && typeof detailsQuery.data.transfer === 'object'
        ? detailsQuery.data.transfer
        : (params.transfer ?? {}),
    [detailsQuery.data?.transfer, params.transfer],
  );
  const activeCurrency = String(transfer.source_currency ?? transfer.currency ?? params.currency ?? getActiveCurrency()).toUpperCase();
  const payoutCurrency = String(transfer.payout_currency ?? params.payoutCurrency ?? activeCurrency).toUpperCase();
  const tone = useMemo(() => {
    const normalized = String(transfer.status ?? transfer.status_text ?? '').toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject')) {
      return { icon: 'close-circle-outline' as const, color: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
    }
    if (normalized.includes('pending') || normalized.includes('process')) {
      return { icon: 'time-outline' as const, color: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
    }
    return { icon: 'checkmark-circle-outline' as const, color: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
  }, [colors.danger, colors.success, colors.warning, transfer.status, transfer.status_text]);

  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(transfer.timeline);
    return normalized.length ? normalized : fallbackTimeline(transfer, params);
  }, [params, transfer]);

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: transfer.source_amount ?? transfer.amount,
          charge: transfer.source_fee ?? transfer.fee ?? transfer.charge,
          total: transfer.source_total_debit ?? transfer.total_amount,
          transactionType: 'Bank Transfer',
          transaction_id: transfer.reference ?? reference,
          method: transfer.transfer_type_label,
          bank: transfer.bank_name,
          account: transfer.masked_account_number ?? transfer.account_number,
          reference: transfer.reference_note ?? transfer.reference ?? reference,
          note: transfer.note,
          status: transfer.status_text ?? transfer.status ?? 'Pending Review',
          date: transfer.created_at,
        },
        activeCurrency,
        [
          { label: 'Recipient', value: String(transfer.account_name ?? '').trim() },
          {
            label: 'Recipient Gets',
            value: formatCurrencyAmount(transfer.recipient_gets ?? transfer.payout_amount ?? 0, payoutCurrency as any),
          },
          {
            label: 'Wallet Debit',
            value: formatCurrencyAmount(transfer.source_total_debit ?? transfer.total_amount ?? 0, activeCurrency as any),
          },
          ...(transfer.fx_label ? [{ label: 'FX Rate', value: String(transfer.fx_label) }] : []),
          { label: 'Settlement ETA', value: String(transfer.settlement_eta ?? '').trim() || 'Manual processing queue' },
        ],
      ),
    [activeCurrency, payoutCurrency, reference, transfer],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Transfer Details"
        subtitle={String(transfer.status_text ?? 'Manual processing').trim()}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !transfer.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading transfer details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !transfer.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load transfer details.')}</Text>
          </View>
        ) : null}

        {transfer.reference ? (
          <>
            <View style={[styles.statusHero, { backgroundColor: tone.bg }]}>
              <AppIcon ionicon={tone.icon} size={22} color={tone.color} />
              <View style={styles.statusHeroBody}>
                <Text style={styles.statusHeroTitle}>{transfer.status_text ?? 'Pending Review'}</Text>
                <Text style={styles.statusHeroText}>Ref {transfer.reference} | {transfer.created_at_diff ?? 'Recent update'}</Text>
              </View>
            </View>

            <BankTransferTimelineCard steps={timeline} />
            <SuccessDetailsCard details={details} />
            <ReceiptActions details={details} transactionReference={String(transfer.reference ?? reference)} />

            <View style={styles.actionRow}>
              <Button label="Back to History" variant="secondary" onPress={() => navigation.navigate('BankTransferHistoryScreen')} />
              <Button label="New Transfer" onPress={() => navigation.navigate('BankTransferScreen')} />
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
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
