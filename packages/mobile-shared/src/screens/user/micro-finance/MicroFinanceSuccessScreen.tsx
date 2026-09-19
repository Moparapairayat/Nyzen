import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

export function MicroFinanceSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const microfinance = (params as any).microfinance ?? {};
  const activeCurrency = String((params as any).walletDebitCurrency ?? getActiveCurrency()).toUpperCase();
  const payoutCurrency = String((params as any).payoutCurrency ?? 'BDT').toUpperCase();
  const transactionReference = String((params as any).reference ?? microfinance.reference ?? '').trim();
  const payoutAmount = Number((params as any).amount ?? microfinance.payout_amount ?? 0);
  const walletDebitAmount = Number((params as any).walletDebitAmount ?? microfinance.source_total_debit ?? 0);
  const timeline = useMemo(
    () =>
      normalizeBankTransferTimeline((params as any).timeline ?? microfinance.timeline).length
        ? normalizeBankTransferTimeline((params as any).timeline ?? microfinance.timeline)
        : [
            {
              code: 'submitted',
              label: 'Submitted',
              description: 'Your microfinance payment request was created and queued for branch validation.',
              at: (params as any).created_at ?? microfinance.created_at ?? null,
              state: 'done',
            },
            {
              code: 'member_validation',
              label: 'Member Validation',
              description: 'NyZen is validating the member reference and institution profile.',
              at: null,
              state: 'active',
            },
            {
              code: 'branch_processing',
              label: 'Branch Processing',
              description: 'The institution branch operations team will process the payment request.',
              at: null,
              state: 'todo',
            },
            {
              code: 'completed',
              label: 'Completed',
              description: 'The institution confirms the collection as settled.',
              at: null,
              state: 'todo',
            },
          ],
    [microfinance.created_at, microfinance.timeline, params],
  );

  const details = buildSuccessDetails(
    {
      amount: walletDebitAmount,
      charge: Number((params as any).charge ?? microfinance.source_fee ?? 0),
      total: walletDebitAmount,
      transactionType: 'Microfinance Payment',
      transaction_id: transactionReference,
      method: (params as any).paymentType,
      bank: (params as any).providerName,
      account: (params as any).memberId,
      reference: transactionReference,
      note: (params as any).branchName ? `Branch: ${(params as any).branchName}` : undefined,
      status: (params as any).statusText ?? 'Processing',
      date: (params as any).created_at,
      newBalance: (params as any).new_balance,
    },
    activeCurrency,
    [
      { label: 'Institution', value: String((params as any).providerName ?? '') },
      { label: 'Payment Type', value: String((params as any).paymentType ?? '') },
      { label: 'Member ID', value: String((params as any).memberId ?? '') },
      { label: 'Member Name', value: String((params as any).memberName ?? '') },
      { label: 'Institution Receives', value: formatCurrencyAmount(payoutAmount, payoutCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(walletDebitAmount, activeCurrency as any) },
      ...((params as any).fxLabel ? [{ label: 'FX Rate', value: String((params as any).fxLabel) }] : []),
      ...((params as any).settlementEta ? [{ label: 'Settlement ETA', value: String((params as any).settlementEta) }] : []),
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Microfinance" subtitle="Submitted" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="time-outline" size={56} color={colors.warning} />
        </View>
        <Text style={styles.title}>Payment Submitted</Text>
        <Text style={styles.subtitle}>
          {formatCurrencyAmount(payoutAmount, payoutCurrency as any)} is now queued for manual branch processing at the selected microfinance institution.
        </Text>

        <BankTransferTimelineCard title="Payment Timeline" steps={timeline} />

        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="Track Payments" onPress={() => navigation.navigate('MicroFinanceHistoryScreen')} />
          <Button
            label="View Details"
            variant="secondary"
            onPress={() =>
              navigation.navigate('MicroFinanceTransactionDetailsScreen', {
                reference: transactionReference,
                microfinance,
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
