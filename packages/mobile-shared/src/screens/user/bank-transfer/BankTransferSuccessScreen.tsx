import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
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
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from './BankTransferTimelineCard';

export function BankTransferSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transfer = (params as any).transfer ?? {};
  const activeCurrency = String((params as any).currency ?? getActiveCurrency()).toUpperCase();
  const payoutCurrency = String(transfer.payout_currency ?? (params as any).payoutCurrency ?? activeCurrency).toUpperCase();
  const transactionReference = String(transfer.reference ?? (params as any).reference ?? (params as any).trx ?? '').trim();
  const sourceTotalDebit = transfer.source_total_debit ?? transfer.total_amount ?? (params as any).total ?? 0;
  const payoutAmount = transfer.recipient_gets ?? transfer.payout_amount ?? (params as any).amount ?? 0;
  const formattedPayoutAmount = formatCurrencyAmount(payoutAmount, payoutCurrency as any);
  const formattedWalletDebit = formatCurrencyAmount(sourceTotalDebit, activeCurrency as any);
  const timeline = useMemo(
    () =>
      normalizeBankTransferTimeline(transfer.timeline).length
        ? normalizeBankTransferTimeline(transfer.timeline)
        : [
            {
              code: 'submitted',
              label: 'Submitted',
              description: 'Your transfer request was created and queued for review.',
              at: transfer.created_at ?? (params as any).created_at ?? null,
              state: 'done',
            },
            {
              code: 'manual_review',
              label: 'Manual Review',
              description: 'NyZen operations will validate the payout details.',
              at: null,
              state: 'active',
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
          ],
    [params, transfer.created_at, transfer.timeline],
  );

  const details = buildSuccessDetails(
    {
      amount: transfer.source_amount ?? transfer.amount ?? sourceTotalDebit,
      charge: transfer.source_fee ?? transfer.fee ?? (params as any).charge,
      total: sourceTotalDebit,
      transactionType: 'Bank Transfer',
      transaction_id: transactionReference,
      method: transfer.transfer_type_label ?? (params as any).method,
      bank: transfer.bank_name ?? (params as any).bank,
      account: transfer.masked_account_number ?? (params as any).account_number,
      reference: transfer.reference_note ?? transactionReference,
      newBalance: (params as any).new_balance,
      note: transfer.note ?? (params as any).note,
      status: transfer.status_text ?? (params as any).status ?? 'Pending Review',
      date: transfer.created_at ?? (params as any).created_at,
    },
    activeCurrency,
    [
      { label: 'Recipient', value: String(transfer.account_name ?? (params as any).recipient ?? '').trim() },
      { label: 'Recipient Gets', value: formattedPayoutAmount },
      { label: 'Wallet Debit', value: formattedWalletDebit },
      ...(transfer.fx_label ? [{ label: 'FX Rate', value: String(transfer.fx_label) }] : []),
      { label: 'Settlement ETA', value: String(transfer.settlement_eta ?? '').trim() || 'Manual processing queue' },
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Bank Transfer" subtitle="Submitted" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="time-outline" size={52} color={colors.warning} />
        </View>
        <Text style={styles.title}>Transfer Submitted</Text>
        <Text style={styles.subtitle}>
          {formattedPayoutAmount} will be delivered to the beneficiary bank. Your wallet debit is {formattedWalletDebit}, and the payout now moves through manual processing.
        </Text>

        <BankTransferTimelineCard steps={timeline} />

        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
          <Button
            label="Track Transfer"
            variant="secondary"
            onPress={() =>
              navigation.navigate('BankTransferTransactionDetailsScreen', {
                reference: transactionReference,
                transfer,
                currency: activeCurrency,
                payoutCurrency,
              })
            }
          />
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
