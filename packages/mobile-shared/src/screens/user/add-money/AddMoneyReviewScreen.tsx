import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';

type Method = {
  id?: string;
  name: string;
  subtitle: string;
  icon: string;
  speed: string;
  provider: string;
  methodCode: string;
  currency: string;
  entryCurrency?: string;
  walletCreditCurrency?: string;
  payableCurrency?: string;
  minAmount: number;
  maxAmount: number;
  feePercent: number;
  feeFixed: number;
};

const toNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function AddMoneyReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const method: Method | null =
    route.params?.method && typeof route.params.method === 'object'
      ? (route.params.method as Method)
      : null;
  const amount = toNumber(route.params?.amount ?? 0);
  const inputAmount = toNumber(route.params?.inputAmount ?? amount);
  const creditCurrency = String(route.params?.creditCurrency ?? method?.walletCreditCurrency ?? method?.currency ?? 'USD').toUpperCase();
  const payableCurrency = String(route.params?.payableCurrency ?? method?.payableCurrency ?? method?.entryCurrency ?? method?.currency ?? 'USD').toUpperCase();
  const fallbackCharge =
    Number((inputAmount * (Number(method?.feePercent ?? 0) / 100) + Number(method?.feeFixed ?? 0)).toFixed(2));
  const charge = toNumber(route.params?.charge ?? fallbackCharge);
  const payable = toNumber(route.params?.payable ?? inputAmount + charge);
  const [error, setError] = useState(String(route.params?.errorMessage ?? ''));
  const currency = String(method?.currency || 'USD').toUpperCase();
  const addMoneyFlowIdRef = useRef(
    `add-money-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const addMoneyProviderReferenceRef = useRef(
    `MOCK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  const mutation = useMutation({
    mutationFn: (payload: { amount: number; method_code: string; currency: string }) =>
      userService.createAddMoney(payload, {
        intentIdempotencyKey: `${addMoneyFlowIdRef.current}:intent`,
        confirmIdempotencyKey: `${addMoneyFlowIdRef.current}:confirm`,
        providerReference: addMoneyProviderReferenceRef.current,
      }),
    onSuccess: async (data) => {
      setError('');
      const checkout = data?.checkout && typeof data.checkout === 'object' ? data.checkout : undefined;
      if (
        checkout?.required &&
        String(checkout?.type ?? '').toLowerCase() === 'hosted_checkout' &&
        typeof checkout?.url === 'string' &&
        checkout.url.trim()
      ) {
        navigation.navigate('MyWebViewScreen', {
          checkoutUrl: checkout.url,
          callbackUrl: checkout.callback_url,
          intentId: data?.intent?.intent_id,
          checkoutSessionId: checkout.session_id,
          method,
          amount,
          inputAmount,
          charge,
          payable,
        });
        return;
      }

      if (checkout?.required) {
        setError('This funding method is no longer supported in the current app build.');
        return;
      }

      const nextBalance = toNumber(data?.new_balance);
      if (data?.new_balance !== undefined && data?.new_balance !== null && session?.user) {
        await updateSession({
          user: {
            ...session.user,
            balance: nextBalance,
          },
        });
      }

      navigation.navigate('AddMoneySuccessScreen', {
        amount: data?.transaction?.amount ?? amount,
        charge: toNumber(data?.transaction?.fee ?? charge),
        total_amount: data?.transaction?.amount ?? amount,
        final_amount: data?.transaction?.net_amount ?? amount,
        payable: Number(
          (
            toNumber(data?.transaction?.amount ?? amount) +
            toNumber(data?.transaction?.fee ?? charge)
          ).toFixed(2),
        ),
        trx: data?.transaction?.reference ?? data?.intent?.intent_id,
        status: data?.transaction?.status ?? data?.intent?.status ?? 'SUCCEEDED',
        created_at:
          data?.transaction?.created_at ?? data?.intent?.created_at ?? new Date().toISOString(),
        note: data?.transaction?.note ?? method?.name ?? 'Add Money',
        reference: data?.transaction?.reference ?? data?.intent?.intent_id,
        new_balance: data?.new_balance,
        method,
      });
    },
    onError: (err: unknown) => {
      setError(extractApiErrorMessage(err, 'Unable to process the add money request.'));
    },
  });

  useEffect(() => {
    const nextError = route.params?.errorMessage;
    if (typeof nextError === 'string') {
      setError(nextError);
    }
  }, [route.params?.errorMessage]);

  const handleConfirm = () => {
    setError('');
    if (!method) {
      setError('Payment method configuration is missing. Go back and select a funding method again.');
      return;
    }
    if (!method.methodCode || !method.currency) {
      setError('Payment method is missing required details.');
      return;
    }
    if (inputAmount <= 0) {
      setError('Invalid amount.');
      return;
    }

    mutation.mutate({
      amount: inputAmount,
      method_code: method.methodCode,
      currency: method.currency,
    });
  };

  const nextStepMessage = !method
    ? 'Select a valid funding method to continue.'
    : method.methodCode === 'CARD_GATEWAY'
      ? 'NyZen will start an instant card payment to complete this top up.'
      : method.methodCode === 'BKASH_PGW'
        ? creditCurrency === 'BDT'
          ? 'NyZen will open secure bKash checkout to complete this top up.'
          : `NyZen will open secure bKash checkout in BDT and credit your ${creditCurrency} wallet after conversion.`
        : `NyZen will submit the funding request to ${method.provider}.`;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Add Money"
        subtitle="Step 3 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!method ? (
          <Card>
            <Text style={styles.sectionTitle}>Funding Method Missing</Text>
            <Text style={styles.infoText}>
              This add money review needs a live funding method from the previous step. Go back and select the payment method again.
            </Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Review Details</Text>
          <View style={styles.methodRow}>
            <View style={styles.methodIcon}>
              <Ionicons name={(method?.icon ?? 'card-outline') as any} size={18} color={colors.primary} />
            </View>
            <View style={styles.methodTextWrap}>
              <Text style={styles.methodTitle}>{method?.name ?? 'Funding method unavailable'}</Text>
              <Text style={styles.methodSubtitle}>{method?.subtitle ?? 'Select a valid payment method to continue.'}</Text>
            </View>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet Credit</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amount, creditCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Processing Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(charge, payableCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total Payable</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(payable, payableCurrency as any)}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>What happens next</Text>
          <View style={styles.infoRow}>
            <Ionicons name="flash-outline" size={18} color={colors.success} />
            <Text style={styles.infoText}>{nextStepMessage}</Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.success} />
            <Text style={styles.infoText}>Wallet credit target: {formatCurrencyAmount(amount, creditCurrency as any)}.</Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="notifications-outline" size={18} color={colors.success} />
            <Text style={styles.infoText}>You will receive confirmation after successful processing.</Text>
          </View>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label="Confirm & Add Money"
          loading={mutation.isPending}
          disabled={mutation.isPending || !method}
          onPress={handleConfirm}
        />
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    methodRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    methodTextWrap: {
      flex: 1,
    },
    methodIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    methodTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    methodSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    infoText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
