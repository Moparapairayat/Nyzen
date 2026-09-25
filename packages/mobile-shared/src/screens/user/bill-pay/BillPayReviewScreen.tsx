import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  ActionButton,
  DetailCard,
  HeroAmount,
  PinSheet,
  PromoCodeField,
  ProviderMark,
  ServiceNote,
  ServicePage,
  fonts,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { checkPromoCode, type AppliedPromo } from '../../../services/promoCodes';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type RouteParams = {
  categoryId?: string;
  categoryName?: string;
  billerLogo?: string | null;
  billerId?: string;
  billerName?: string;
  accountLabel?: string;
  accountNumber?: string;
  amount?: number;
  customerName?: string;
  billingMonth?: string;
};

function monthLabel(value?: string) {
  const [year, month] = String(value ?? '')
    .split('-')
    .map(Number);
  if (!year || !month) return value ?? '';
  return new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/** Pay bills, step 3: what it costs from the wallet, then the PIN. */
export function BillPayReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = (route.params ?? {}) as RouteParams;
  const [pinOpen, setPinOpen] = useState(false);
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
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
  const sourceCurrency =
    String(preview.source_currency ?? source?.wallet?.currency ?? activeCurrency)
      .trim()
      .toUpperCase() || activeCurrency;
  const payoutCurrency =
    String(preview.payout_currency ?? 'BDT')
      .trim()
      .toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? source?.wallet?.available_balance ?? 0);
  const settlementEta = String(preview.settlement_eta ?? 'Usually paid within 30 minutes');
  const reviewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, "We couldn't work out this payment. Please try again.")
    : null;
  const ready = !previewQuery.isLoading && !reviewError && totalDebit > 0;
  const shortOf = ready && availableBalance + 0.00001 < totalDebit;
  const billerName = params.billerName ?? 'the biller';

  const billRows = [
    { label: 'Biller', value: billerName },
    {
      label: String(customerReference.label ?? params.accountLabel ?? 'Account number'),
      value: params.accountNumber ?? '',
    },
    ...(params.customerName ? [{ label: 'Name on the bill', value: params.customerName }] : []),
    ...(params.billingMonth ? [{ label: 'Billing month', value: monthLabel(params.billingMonth) }] : []),
  ];
  const moneyRows = [
    { label: 'Bill amount', value: formatCurrencyAmount(payoutAmount, payoutCurrency as any) },
    { label: 'Fee', value: formatCurrencyAmount(sourceFee, sourceCurrency as any), free: sourceFee <= 0 },
    ...(sourceCurrency !== payoutCurrency && preview.fx_label
      ? [{ label: 'Exchange rate', value: String(preview.fx_label), muted: true }]
      : []),
  ];

  const pay = (pin: string) => {
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: 'Paying your bill',
      subtitle: `Sending ${formatCurrencyAmount(payoutAmount, payoutCurrency as any)} to ${billerName}.`,
      accent: colors.primary,
      icon: 'billPay',
      summary: { amount: formatCurrencyAmount(payoutAmount, payoutCurrency as any), name: billerName },
      steps: ['Securing the payment', 'Checking the account', 'Sending to the biller'],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.createWalletBillPay(
          {
            category: params.categoryId ?? params.categoryName ?? '',
            biller_id: params.billerId,
            biller: params.billerName ?? '',
            account_number: params.accountNumber ?? '',
            amount: Number(params.amount ?? 0),
            pin,
            customer_name: params.customerName,
            billing_month: params.billingMonth,
            currency: activeCurrency,
          },
          billPayIdempotencyKeyRef.current,
        );
        const wallet = response?.wallet ?? {};
        const billPayment = wallet?.bill_payment ?? {};
        const transaction = wallet?.transaction ?? {};
        const newBalance = wallet?.new_balance ?? response?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        return {
          nextScreen: 'BillPaySuccessScreen',
          nextParams: {
            categoryId: params.categoryId,
            categoryName: params.categoryName,
            billerLogo: params.billerLogo,
            billerName: params.billerName,
            accountLabel: params.accountLabel,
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
  };

  return (
    <ServicePage
      title="Review"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <ActionButton
          label={ready ? `Pay ${formatCurrencyAmount(totalDebit, sourceCurrency as any)}` : 'Pay'}
          onPress={() => setPinOpen(true)}
          disabled={!ready || shortOf}
          secure
        />
      }
    >
      <HeroAmount
        mark={<ProviderMark name={billerName} imageUrl={params.billerLogo} size={56} />}
        label="You're paying"
        amount={formatCurrencyAmount(payoutAmount, payoutCurrency as any)}
        sub={`to ${billerName}${params.categoryName ? ` · ${params.categoryName}` : ''}`}
      />

      <DetailCard rows={billRows} />

      {previewQuery.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Working out the cost…</Text>
        </View>
      ) : reviewError ? (
        <>
          <ServiceNote tone="danger">{reviewError}</ServiceNote>
          <Pressable style={styles.retry} onPress={() => void previewQuery.refetch()} accessibilityRole="button">
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </>
      ) : (
        <DetailCard
          style={styles.money}
          rows={moneyRows}
          total={{ label: 'You pay', value: formatCurrencyAmount(totalDebit, sourceCurrency as any) }}
        />
      )}

      {shortOf ? (
        <>
          <ServiceNote tone="danger">
            Your {sourceCurrency} balance is {formatCurrencyAmount(availableBalance, sourceCurrency as any)}. Add money
            to pay this bill.
          </ServiceNote>
          <Pressable
            style={styles.retry}
            onPress={() => navigation.navigate('AddMoneyScreen', { currency: sourceCurrency })}
            accessibilityRole="button"
          >
            <Text style={styles.retryText}>Add money</Text>
          </Pressable>
        </>
      ) : ready ? (
        <ServiceNote icon="clock">{settlementEta}. We'll let you know when the biller confirms it.</ServiceNote>
      ) : null}

      <View style={styles.promo}>
        <PromoCodeField
          value={promo}
          currency={sourceCurrency as any}
          disabled={!ready}
          onChange={setPromo}
          onApply={(code) => checkPromoCode('bill_pay', code, { amount: totalDebit })}
        />
      </View>

      <PinSheet
        visible={pinOpen}
        title="Confirm bill payment"
        summary={`${formatCurrencyAmount(payoutAmount, payoutCurrency as any)} → ${billerName}`}
        icon="billPay"
        onClose={() => setPinOpen(false)}
        onSubmit={pay}
      />
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    promo: {
      marginTop: spacing.m,
    },
    money: {
      marginTop: spacing.m,
    },
    loading: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingVertical: spacing.l,
    },
    loadingText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    retry: {
      alignSelf: 'flex-start',
      marginTop: spacing.s,
      paddingVertical: spacing.xs,
    },
    retryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
