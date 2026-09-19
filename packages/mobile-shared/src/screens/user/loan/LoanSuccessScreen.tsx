import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

export function LoanSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const params = route.params ?? {};
  const loan = (params as any).loan ?? {};
  const repayment = (params as any).repayment ?? {};
  const repaymentFlow = String((params as any).flow ?? '').trim().toLowerCase() === 'repayment';
  const transactionReference = String((params as any).reference ?? loan.reference ?? (params as any).trx ?? (params as any).transaction_id ?? '').trim();
  const activeCurrency = getActiveCurrency();
  const principalBdt = Number((params as any).principalBdt ?? loan.principal_bdt ?? 0);
  const principalCurrency = String((params as any).principalCurrency ?? loan.principal_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const walletCreditAmount = Number((params as any).walletCreditAmount ?? loan.wallet_credit_amount ?? (params as any).amount ?? 0);
  const walletCreditCurrency = String((params as any).walletCreditCurrency ?? loan.wallet_credit_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const nextDueAt = String((params as any).nextDueAt ?? loan.next_due_at ?? '').trim();
  const nextDue = nextDueAt
    ? new Date(nextDueAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'See repayment schedule';
  const timeline = Array.isArray((params as any).timeline) ? (params as any).timeline : Array.isArray(loan.timeline) ? loan.timeline : [];
  const details = buildSuccessDetails(
    {
      ...params,
      amount: repaymentFlow
        ? Number(repayment.amount ?? (params as any).amount ?? 0)
        : walletCreditAmount,
      status: repaymentFlow ? (loan.loan_status ?? loan.status ?? 'Active') : 'Active',
      method: repaymentFlow ? 'Wallet debit' : (params.method ?? 'Wallet credit'),
      transactionType: repaymentFlow ? 'Loan Repayment' : (params.transactionType ?? 'Loan Disbursement'),
    },
    activeCurrency,
  );
  const tenureMonths =
    Number(String(params.note ?? '').match(/(\d+)/)?.[1] ?? 6) || 6;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title={repaymentFlow ? 'Repayment Successful' : 'Loan Approved'}
        subtitle={repaymentFlow ? 'Loan balance updated successfully' : 'Wallet credited successfully'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.successCard}>
          <View style={styles.iconWrap}>
            <AppIcon ionicon="checkmark-circle" size={56} color={colors.success} />
          </View>
          <Text style={styles.successTitle}>{repaymentFlow ? 'Repayment successful' : 'Loan approved'}</Text>
          <Text style={styles.successSubtitle}>
            {repaymentFlow
              ? 'Your NyZen loan balance was updated and the latest installment has been recorded.'
              : 'Your NyZen loan is now active and the approved amount has already been credited to your wallet.'}
          </Text>
          <View style={styles.metaRow}>
            <View style={styles.metaPill}>
              <AppIcon ionicon="wallet-outline" size={12} color={colors.body} />
              <Text style={styles.metaText}>
                {repaymentFlow
                  ? formatCurrencyAmount(
                      Number(repayment.amount ?? (params as any).amount ?? 0),
                      String(repayment.currency ?? walletCreditCurrency).toUpperCase() as any,
                    )
                  : formatCurrencyAmount(walletCreditAmount, walletCreditCurrency as any)}
              </Text>
            </View>
            <View style={styles.metaPill}>
              <AppIcon ionicon="calendar-outline" size={12} color={colors.body} />
              <Text style={styles.metaText}>{repaymentFlow ? `Status ${loan.loan_status ?? loan.status ?? 'Active'}` : `Next due ${nextDue}`}</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.summaryCard}>
          {repaymentFlow ? (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Repaid Amount</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number((params as any).principalBdt ?? (params as any).repaymentPreview?.amount_bdt ?? 0), 'BDT' as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(repayment.amount ?? (params as any).amount ?? 0), String(repayment.currency ?? walletCreditCurrency).toUpperCase() as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Remaining Balance</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(loan.remaining_balance_bdt ?? (params as any).total ?? 0), 'BDT' as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Next Due</Text>
                <Text style={styles.summaryValue}>{loan.next_due_at ? new Date(loan.next_due_at).toLocaleDateString() : 'Completed'}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Loan Status</Text>
                <Text style={styles.summaryValue}>
                  {String(loan.loan_status ?? loan.status ?? 'Active')
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (char) => char.toUpperCase())}
                </Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Loan Principal</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(principalBdt, principalCurrency as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Credit</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(walletCreditAmount, walletCreditCurrency as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Monthly Installment</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(params.monthly ?? loan.monthly_installment ?? 0), 'BDT' as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total Repayable</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(params.total ?? loan.total_repayable ?? 0), 'BDT' as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Next Due</Text>
                <Text style={styles.summaryValue}>{nextDue}</Text>
              </View>
            </>
          )}
        </Card>

        {timeline.length ? (
          <Card>
            <Text style={styles.timelineTitle}>Loan Timeline</Text>
            {timeline.map((step: any) => (
              <View key={String(step.code ?? step.label)} style={styles.timelineRow}>
                <View style={styles.timelineDot} />
                <View style={styles.timelineBody}>
                  <Text style={styles.timelineLabel}>{String(step.label ?? 'Step')}</Text>
                  <Text style={styles.timelineDescription}>{String(step.description ?? '')}</Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        <SuccessDetailsCard details={details} />

        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
            <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
            <Button
              label={repaymentFlow ? 'View Loan Details' : 'View Repayment'}
              variant="secondary"
              onPress={() =>
                navigation.navigate(repaymentFlow ? 'LoanDetailsScreen' : 'LoanRepaymentScreen', repaymentFlow
                  ? {
                      reference: loan.reference ?? transactionReference,
                      loan,
                    }
                  : {
                      readOnly: true,
                      offer: {
                        amount: principalBdt,
                        currency: principalCurrency,
                        tenure_months: tenureMonths,
                        monthly_installment: Number(params.monthly ?? loan.monthly_installment ?? 0),
                        service_fee: Number(params.fee ?? loan.service_fee_bdt ?? 0),
                        total_repayable: Number(params.total ?? loan.total_repayable ?? 0),
                        wallet_credit_amount: walletCreditAmount,
                        wallet_credit_currency: walletCreditCurrency,
                        next_due_at: nextDueAt,
                        label: 'Loan',
                      },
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
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    successCard: {
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    iconWrap: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: isDark ? 'rgba(34,197,94,0.18)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    successTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
    },
    successSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    metaRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    metaText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.body,
    },
    summaryCard: {
      marginBottom: spacing.m,
      gap: spacing.s,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      flexShrink: 1,
      textAlign: 'right',
    },
    timelineTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    timelineRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    timelineDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      marginTop: 4,
      backgroundColor: colors.primary,
    },
    timelineBody: {
      flex: 1,
    },
    timelineLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    timelineDescription: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    actionRow: {
      gap: spacing.s,
    },
  });
