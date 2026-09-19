import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

export function MfsSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const mfs = params.mfs ?? {};
  const transaction = params.transaction ?? {};
  const preview = params.preview ?? {};
  const provider = params.provider ?? {};
  const sourceCurrency = String(params.currency ?? mfs.wallet_debit_currency ?? preview.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(params.payoutCurrency ?? mfs.payout_currency ?? preview.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const transactionReference = String(transaction.reference ?? transaction.trx ?? mfs.reference ?? mfs.mfs_id ?? '').trim();
  const payoutAmount = Number(mfs.amount ?? preview.payout_amount ?? preview.recipient_gets ?? 0);
  const walletDebitAmount = Number(mfs.wallet_debit_amount ?? preview.total_debit ?? 0);
  const serviceFee = Number(mfs.charge ?? preview.source_fee ?? 0);
  const timeline = useMemo(
    () => {
      const normalized = normalizeBankTransferTimeline(mfs.timeline ?? transaction.timeline);
      return normalized.length
        ? normalized
        : [
            {
              code: 'submitted',
              label: 'Submitted',
              description: 'Your MFS transfer request was created and queued for recipient validation.',
              at: mfs.created_at ?? transaction.created_at ?? null,
              state: 'done',
            },
            {
              code: 'validation',
              label: 'Recipient Validation',
              description: 'NyZen is validating the recipient wallet and selected service configuration.',
              at: null,
              state: 'active',
            },
            {
              code: 'processing',
              label: 'Wallet Processing',
              description: 'The selected wallet operations channel will process the transfer request.',
              at: null,
              state: 'todo',
            },
            {
              code: 'completed',
              label: 'Completed',
              description: 'The recipient wallet provider confirms the transfer as settled.',
              at: null,
              state: 'todo',
            },
          ];
    },
    [mfs.created_at, mfs.timeline, transaction.created_at, transaction.timeline],
  );

  const details = buildSuccessDetails(
    {
      amount: walletDebitAmount,
      charge: serviceFee,
      total: walletDebitAmount,
      transactionType: 'MFS Transfer',
      transaction_id: transactionReference,
      method: 'Personal Wallet Transfer',
      bank: provider.name,
      account: mfs.account_number ?? transaction.masked_account_number ?? params.accountNumber,
      reference: transactionReference,
      note: params.purpose ? `Purpose: ${params.purpose}` : undefined,
      status: mfs.status_text ?? transaction.status_text ?? transaction.status ?? 'Pending Review',
      date: mfs.created_at ?? transaction.created_at,
      newBalance: params.new_balance,
    },
    sourceCurrency,
    [
      { label: 'Provider', value: String(provider.name ?? transaction.provider_name ?? mfs.provider ?? '').trim() },
      { label: 'Recipient Gets', value: formatCurrencyAmount(payoutAmount, payoutCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(walletDebitAmount, sourceCurrency as any) },
      ...(preview.fx_label ? [{ label: 'FX Rate', value: String(preview.fx_label) }] : []),
      ...(preview.settlement_eta ? [{ label: 'Settlement ETA', value: String(preview.settlement_eta) }] : []),
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="MFS" subtitle="Submitted" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="time-outline" size={56} color={colors.warning} />
        </View>
        <Text style={styles.title}>Transfer Submitted</Text>
        <Text style={styles.subtitle}>
          {formatCurrencyAmount(payoutAmount, payoutCurrency as any)} is now queued for secure recipient validation and manual MFS processing.
        </Text>

        <BankTransferTimelineCard title="Transfer Timeline" steps={timeline} />
        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />

        <View style={styles.actionRow}>
          <Button
            label="Track Transfer"
            onPress={() =>
              navigation.navigate('MfsTransactionDetailsScreen', {
                reference: transactionReference,
                mfs: mfs.reference ? mfs : transaction,
                currency: sourceCurrency,
                payoutCurrency,
              })
            }
          />
          <Button label="View History" variant="secondary" onPress={() => navigation.navigate('MfsHistoryScreen')} />
          <Button label="New MFS Transfer" variant="secondary" onPress={() => navigation.navigate('MfsScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: spacing.l, alignItems: 'center', justifyContent: 'flex-start' },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(180, 83, 9, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: { fontFamily: fonts.bold, fontSize: 18, color: colors.text, marginBottom: spacing.s },
    subtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.body, textAlign: 'center', marginBottom: spacing.l },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
