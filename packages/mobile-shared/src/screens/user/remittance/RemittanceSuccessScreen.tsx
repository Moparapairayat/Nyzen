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
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

function fallbackTimeline(remittance: Record<string, any>) {
  return [
    {
      code: 'submitted',
      label: 'Submitted',
      description: 'NyZen received and secured your remittance request.',
      at: remittance.created_at ?? null,
      state: 'done',
    },
    {
      code: 'compliance_review',
      label: 'Compliance Review',
      description: 'Recipient details and corridor compliance are being checked.',
      at: null,
      state: 'active',
    },
    {
      code: 'partner_processing',
      label: 'Partner Processing',
      description: 'The payout partner will prepare the selected delivery method after approval.',
      at: null,
      state: 'todo',
    },
    {
      code: 'delivered',
      label: 'Delivered',
      description: remittance.settlement_eta ?? 'Expected after partner confirmation.',
      at: null,
      state: 'todo',
    },
  ];
}

export function RemittanceSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const params = route.params ?? {};
  const remittance = (params as any).remittance ?? {};
  const transaction = (params as any).transaction ?? {};
  const preview = (params as any).preview ?? {};
  const recipient = (params as any).recipient ?? {};
  const beneficiary = (params as any).beneficiary ?? null;
  const corridor = (params as any).corridor ?? {};
  const deliveryMethod = (params as any).deliveryMethod ?? {};
  const activeCurrency = String((params as any).currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(remittance.payout_currency ?? preview.payout_currency ?? corridor.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const transactionReference = String(transaction.reference ?? transaction.trx ?? remittance.reference ?? '').trim();
  const formattedPayoutAmount = formatCurrencyAmount(remittance.amount ?? preview.recipient_gets ?? 0, payoutCurrency as any);
  const formattedWalletDebit = formatCurrencyAmount(remittance.wallet_debit_amount ?? preview.total_debit ?? 0, activeCurrency as any);
  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(remittance.timeline);
    return normalized.length ? normalized : fallbackTimeline({ ...remittance, settlement_eta: preview.settlement_eta });
  }, [preview.settlement_eta, remittance]);

  const details = buildSuccessDetails(
    {
      amount: preview.source_amount ?? remittance.wallet_debit_amount ?? 0,
      charge: remittance.charge ?? preview.source_fee ?? 0,
      total: remittance.wallet_debit_amount ?? preview.total_debit ?? 0,
      transactionType: 'Remittance',
      transaction_id: transactionReference,
      method: deliveryMethod.label ?? remittance.delivery_method,
      reference: transactionReference,
      note: (params as any).note,
      status: remittance.status_text ?? 'Pending Review',
      date: remittance.created_at,
      newBalance: (params as any).new_balance,
    },
    activeCurrency,
    [
      { label: 'Recipient', value: String(recipient.recipient_name ?? remittance.recipient_name ?? '').trim() },
      { label: 'Destination', value: String(remittance.destination_country ?? corridor.country ?? '').trim() },
      { label: 'Recipient Gets', value: formattedPayoutAmount },
      { label: 'Wallet Debit', value: formattedWalletDebit },
      ...(preview.fx_label ? [{ label: 'FX Rate', value: String(preview.fx_label) }] : []),
      { label: 'Settlement ETA', value: String(preview.settlement_eta ?? 'Manual payout processing') },
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Remittance" subtitle="Submitted" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="time-outline" size={52} color={colors.warning} />
        </View>
        <Text style={styles.title}>Remittance Submitted</Text>
        <Text style={styles.subtitle}>
          {formattedPayoutAmount} is now queued for manual remittance processing. Your wallet debit is {formattedWalletDebit}, and NyZen will update the delivery timeline after review.
        </Text>

        <BankTransferTimelineCard title="Remittance Timeline" steps={timeline} />
        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />

        <View style={styles.actionRow}>
          <Button
            label="Track Transfer"
            variant="secondary"
            onPress={() =>
              navigation.navigate('RemittanceTransactionDetailsScreen', {
                reference: transactionReference,
                remittance: transaction,
                currency: activeCurrency,
                payoutCurrency,
              })
            }
          />
          <Button
            label="Repeat Transfer"
            variant="secondary"
            onPress={() =>
              navigation.navigate('RemittanceDetailsScreen', {
                corridor,
                deliveryMethodCode: deliveryMethod.code ?? remittance.delivery_method,
                sourceCurrency: activeCurrency,
                selectedBeneficiary: beneficiary,
                prefillRecipient: {
                  recipient_name: recipient.recipient_name ?? remittance.recipient_name,
                  recipient_phone: recipient.recipient_phone ?? remittance.recipient_phone,
                  recipient_address: recipient.recipient_address ?? remittance.recipient_address,
                  payout_provider: recipient.payout_provider ?? remittance.payout_provider,
                  payout_account: recipient.payout_account ?? remittance.payout_account,
                  purpose: (params as any).purpose ?? remittance.purpose,
                },
              })
            }
          />
          <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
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
    subtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.body, textAlign: 'center', marginBottom: spacing.l, lineHeight: 20 },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
