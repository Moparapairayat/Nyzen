import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { AddMoneyMethod, MethodMark, currencyFlag, speedLabel } from './addMoneyMethods';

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
  const method: AddMoneyMethod | null =
    route.params?.method && typeof route.params.method === 'object' ? (route.params.method as AddMoneyMethod) : null;
  const amount = toNumber(route.params?.amount ?? 0);
  const inputAmount = toNumber(route.params?.inputAmount ?? amount);
  const creditCurrency = String(
    route.params?.creditCurrency ?? method?.walletCreditCurrency ?? method?.currency ?? 'USD',
  ).toUpperCase();
  const inputCurrency = String(
    route.params?.inputCurrency ?? method?.entryCurrency ?? method?.payableCurrency ?? method?.currency ?? 'USD',
  ).toUpperCase();
  const payableCurrency = String(
    route.params?.payableCurrency ?? method?.payableCurrency ?? method?.entryCurrency ?? method?.currency ?? 'USD',
  ).toUpperCase();
  const fallbackCharge = Number(
    (inputAmount * (Number(method?.feePercent ?? 0) / 100) + Number(method?.feeFixed ?? 0)).toFixed(2),
  );
  const charge = toNumber(route.params?.charge ?? fallbackCharge);
  const payable = toNumber(route.params?.payable ?? inputAmount + charge);
  const [error, setError] = useState(String(route.params?.errorMessage ?? ''));
  const isBkash = method?.methodCode === 'BKASH_PGW';
  const addMoneyFlowIdRef = useRef(`add-money-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const addMoneyProviderReferenceRef = useRef(`MOCK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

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
          inputCurrency,
          creditCurrency,
          payableCurrency,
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
        payable: Number((toNumber(data?.transaction?.amount ?? amount) + toNumber(data?.transaction?.fee ?? charge)).toFixed(2)),
        trx: data?.transaction?.reference ?? data?.intent?.intent_id,
        status: data?.transaction?.status ?? data?.intent?.status ?? 'SUCCEEDED',
        created_at: data?.transaction?.created_at ?? data?.intent?.created_at ?? new Date().toISOString(),
        note: data?.transaction?.note ?? method?.name ?? 'Add Money',
        reference: data?.transaction?.reference ?? data?.intent?.intent_id,
        new_balance: data?.new_balance,
        currency: creditCurrency,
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

  const nextStep = !method
    ? 'Go back and choose how you want to pay.'
    : isBkash
      ? "You'll finish paying on bKash's secure page, then come straight back here."
      : method.methodCode === 'CARD_GATEWAY'
        ? 'Your card is charged right away and the money lands in your balance.'
        : `${method.provider} processes this payment.`;

  const rows: Array<{ label: string; value: string; free?: boolean }> = [
    { label: 'You pay', value: formatCurrencyAmount(payable, payableCurrency as any) },
    { label: 'Fee', value: charge > 0 ? formatCurrencyAmount(charge, payableCurrency as any) : 'Free', free: charge <= 0 },
    ...(inputCurrency !== creditCurrency
      ? [{ label: 'Exchange', value: `${inputCurrency} → ${creditCurrency}` }]
      : []),
    {
      label: 'Arrives',
      value: !method ? '--' : speedLabel(method) === 'Arrives instantly' ? 'Instantly' : speedLabel(method),
    },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Review</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroFlag}>
            <Text style={styles.heroFlagText}>{currencyFlag(creditCurrency)}</Text>
          </View>
          <Text style={styles.heroLabel}>You're adding</Text>
          <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrencyAmount(amount, creditCurrency as any)}
          </Text>
          <Text style={styles.heroSub}>to your {creditCurrency} balance</Text>
        </View>

        {method ? (
          <View style={styles.methodCard}>
            <MethodMark method={method} size={40} colors={colors} />
            <View style={styles.rowText}>
              <Text style={styles.methodTitle}>{method.name}</Text>
              <Text style={styles.methodBody} numberOfLines={1}>
                {method.subtitle}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.missingCard}>
            <AppIcon name="warning" size={18} color={colors.warning} weight="fill" />
            <Text style={styles.missingText}>The payment method is missing. Go back and choose one again.</Text>
          </View>
        )}

        <View style={styles.card}>
          {rows.map((row, index) => (
            <View key={row.label} style={[styles.row, index === 0 && styles.rowFirst]}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              {row.free ? (
                <View style={styles.freePill}>
                  <Text style={styles.freeText}>Free</Text>
                </View>
              ) : (
                <Text style={styles.rowValue}>{row.value}</Text>
              )}
            </View>
          ))}
          <View style={styles.row}>
            <Text style={styles.totalLabel}>You get</Text>
            <Text style={styles.totalValue}>{formatCurrencyAmount(amount, creditCurrency as any)}</Text>
          </View>
        </View>

        <View style={styles.nextCard}>
          <AppIcon name={isBkash ? 'external' : 'lightning'} size={18} color={colors.primary} weight="fill" />
          <Text style={styles.nextText}>{nextStep}</Text>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            (mutation.isPending || !method) && styles.primaryButtonDisabled,
            pressed && !mutation.isPending && styles.pressed,
          ]}
          disabled={mutation.isPending || !method}
          onPress={handleConfirm}
          accessibilityRole="button"
        >
          {mutation.isPending ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.white} />
              <Text style={styles.primaryText}>{isBkash ? 'Opening bKash…' : 'Processing…'}</Text>
            </View>
          ) : (
            <Text style={styles.primaryText}>
              {isBkash ? 'Continue to bKash' : `Pay ${formatCurrencyAmount(payable, payableCurrency as any)}`}
            </Text>
          )}
        </Pressable>
        <View style={styles.secureRow}>
          <AppIcon name="lock" size={13} color={colors.muted} weight="fill" />
          <Text style={styles.secureText}>Secure payment</Text>
        </View>
      </View>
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
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerSpacer: {
      width: 44,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    heroFlag: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    heroFlagText: {
      fontSize: 28,
    },
    heroLabel: {
      marginTop: spacing.m,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    heroAmount: {
      marginTop: 4,
      fontSize: 42,
      lineHeight: 50,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    heroSub: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    methodCard: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    missingCard: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251,191,36,0.1)' : '#FEF6E4',
    },
    missingText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    methodTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    methodBody: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    card: {
      marginTop: spacing.s + 4,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    freePill: {
      paddingHorizontal: spacing.s + 2,
      height: 24,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    freeText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    totalLabel: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    totalValue: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    nextCard: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    nextText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    errorBanner: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.s,
    },
    primaryButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryButtonDisabled: {
      opacity: 0.45,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    secureRow: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
