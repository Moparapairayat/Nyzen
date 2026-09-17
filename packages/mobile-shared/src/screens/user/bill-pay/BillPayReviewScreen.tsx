import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type RouteParams = {
  categoryId?: string;
  categoryName?: string;
  billerId?: string;
  billerName?: string;
  accountNumber?: string;
  amount?: number;
  customerName?: string;
  billingMonth?: string;
};

export function BillPayReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const activeCurrency = getActiveCurrency();
  const billPayIdempotencyKeyRef = useRef(`bill-pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: [
      'wallet-bill-pay-preview',
      params.categoryId,
      params.billerId,
      params.accountNumber,
      params.amount,
      params.customerName,
      params.billingMonth,
      activeCurrency,
    ],
    queryFn: () =>
      userService.getWalletBillPayPreview({
        category: params.categoryId ?? params.categoryName ?? '',
        biller_id: params.billerId,
        biller: params.billerName,
        account_number: params.accountNumber ?? '',
        amount: Number(params.amount ?? 0),
        customer_name: params.customerName,
        billing_month: params.billingMonth,
        currency: activeCurrency,
      }),
    enabled:
      Boolean(params.categoryId || params.categoryName) &&
      Boolean(params.billerId || params.billerName) &&
      Boolean(params.accountNumber) &&
      Number(params.amount ?? 0) > 0,
    staleTime: 20_000,
    retry: false,
  });

  const preview = previewQuery.data?.quote ?? {};
  const source = previewQuery.data?.source ?? {};
  const customerReference = previewQuery.data?.customer_reference ?? {};
  const sourceCurrency = String(preview.source_currency ?? source?.wallet?.currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const payoutCurrency = String(preview.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceAmount = Number(preview.source_amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? source?.wallet?.available_balance ?? 0);
  const reviewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your bill payment preview.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Bill Pay"
        subtitle="Review and submit"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Biller Summary</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Category</Text>
            <Text style={styles.value}>{params.categoryName ?? 'Bill'}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Biller</Text>
            <Text style={styles.value}>{params.billerName ?? 'Biller'}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>{customerReference.label ?? 'Customer Number'}</Text>
            <Text style={styles.value}>{params.accountNumber}</Text>
          </View>
          {params.customerName ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Customer Name</Text>
              <Text style={styles.value}>{params.customerName}</Text>
            </View>
          ) : null}
          {params.billingMonth ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Billing Month</Text>
              <Text style={styles.value}>{params.billingMonth}</Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payment Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Calculating live bill payment preview...</Text>
            </View>
          ) : null}
          {reviewError ? <Text style={styles.errorText}>{reviewError}</Text> : null}
          {!previewQuery.isLoading && !reviewError ? (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Recipient Gets</Text>
                <Text style={styles.value}>{formatCurrencyAmount(payoutAmount, payoutCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Wallet Debit</Text>
                <Text style={styles.value}>{formatCurrencyAmount(sourceAmount, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Service Fee</Text>
                <Text style={styles.value}>{formatCurrencyAmount(sourceFee, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Total Debit</Text>
                <Text style={styles.value}>{formatCurrencyAmount(totalDebit, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Available Balance</Text>
                <Text style={styles.value}>{formatCurrencyAmount(availableBalance, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Settlement ETA</Text>
                <Text style={styles.value}>{String(preview.settlement_eta ?? 'Processing within 30 minutes')}</Text>
              </View>
              {preview.fx_label ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>FX Breakdown</Text>
                  <Text style={styles.infoValue}>{String(preview.fx_label)}</Text>
                </View>
              ) : null}
              <View style={styles.processingCard}>
                <Text style={styles.processingTitle}>Manual Processing Workflow</Text>
                <Text style={styles.processingText}>
                  Your bill payment will be submitted first, then validated and pushed to the selected Bangladesh biller.
                </Text>
              </View>
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorize with PIN</Text>
          <Input
            label="Transaction PIN"
            placeholder="Enter your PIN"
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
            errorText={submitError ?? undefined}
          />
        </Card>

        <Button
          label={isSubmitting ? 'Submitting...' : 'Submit Bill Payment'}
          disabled={isSubmitting || previewQuery.isLoading || Boolean(reviewError)}
          onPress={async () => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Bill Payment',
              subtitle: 'NyZen is validating the biller and securing this payment request.',
              accent: colors.primary,
              steps: ['Securing request', 'Validating biller', 'Submitting payment'],
              minDurationMs: 1800,
              execute: async () => {
                const idempotencyKey = billPayIdempotencyKeyRef.current;
                const response = await userService.createWalletBillPay(
                  {
                    category: params.categoryId ?? params.categoryName ?? '',
                    biller_id: params.billerId,
                    biller: params.billerName ?? '',
                    account_number: params.accountNumber ?? '',
                    amount: Number(params.amount ?? 0),
                    pin: pin.trim(),
                    customer_name: params.customerName,
                    billing_month: params.billingMonth,
                    currency: activeCurrency,
                  },
                  idempotencyKey,
                );
                const wallet = response?.wallet ?? {};
                const billPayment = wallet?.bill_payment ?? {};
                const transaction = wallet?.transaction ?? {};
                const newBalance = wallet?.new_balance ?? response?.new_balance;
                if (typeof newBalance === 'number' && session?.user) {
                  await updateSession({
                    user: {
                      ...session.user,
                      balance: newBalance,
                    },
                  });
                }
                return {
                  nextScreen: 'BillPaySuccessScreen',
                  nextParams: {
                    categoryName: params.categoryName,
                    billerName: params.billerName,
                    accountNumber: params.accountNumber,
                    customerName: params.customerName,
                    billingMonth: params.billingMonth,
                    amount: billPayment.bill_amount ?? preview.payout_amount ?? params.amount,
                    payoutCurrency: billPayment.bill_currency ?? payoutCurrency,
                    walletDebitAmount: billPayment.wallet_debit_amount ?? preview.total_debit,
                    walletDebitCurrency: billPayment.wallet_debit_currency ?? sourceCurrency,
                    charge: billPayment.fee ?? preview.source_fee ?? 0,
                    status: billPayment.status ?? 'PROCESSING',
                    statusText: billPayment.status_text ?? 'Processing',
                    created_at: billPayment.created_at ?? transaction.created_at ?? new Date().toISOString(),
                    reference: transaction.reference ?? transaction.trx ?? billPayment.bill_payment_id,
                    timeline: billPayment.timeline ?? transaction.timeline ?? [],
                    new_balance: newBalance,
                    settlementEta: preview.settlement_eta,
                    fxLabel: preview.fx_label,
                  },
                };
              },
            });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    rowBetween: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    label: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
    },
    value: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    errorText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.danger,
    },
    infoCard: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: 16,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    infoLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    infoValue: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    processingCard: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    processingTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    processingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
  });
