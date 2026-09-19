import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { Button, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';

type AddMoneyMethod = {
  name?: string;
  provider?: string;
  methodCode?: string;
  speed?: string;
  currency?: string;
};

type RouteParams = {
  checkoutUrl?: string;
  callbackUrl?: string;
  intentId?: string;
  checkoutSessionId?: string;
  amount?: number;
  charge?: number;
  payable?: number;
  inputAmount?: number;
  inputCurrency?: string;
  creditCurrency?: string;
  payableCurrency?: string;
  method?: AddMoneyMethod;
};

type PaymentReturnMessage = {
  source?: string;
  status?: string;
  intent_id?: string;
  payment_id?: string;
  channel?: string;
};

const stripQueryAndHash = (value: string) => value.split('#')[0]?.split('?')[0]?.replace(/\/+$/, '') ?? '';

const readQueryParam = (url: string, key: string): string => {
  const queryString = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const params = new URLSearchParams(queryString);
  return String(params.get(key) ?? '').trim();
};

const isFailureStatus = (status: string) =>
  ['failed', 'cancelled', 'canceled', 'expired'].includes(status.trim().toLowerCase());

export function MyWebViewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;
  const handledCallbackRef = useRef(false);
  const paymentIdRef = useRef('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState('');

  const checkoutUrl = String(params.checkoutUrl ?? '').trim();
  const callbackUrl = String(params.callbackUrl ?? '').trim();
  const intentId = String(params.intentId ?? '').trim();
  const checkoutSessionId = String(params.checkoutSessionId ?? '').trim();
  const amount = Number(params.amount ?? 0);
  const charge = Number(params.charge ?? 0);
  const payable = Number(params.payable ?? amount + charge);
  const method = params.method;

  const returnToReview = useCallback(
    (errorMessage?: string) => {
      navigation.replace('AddMoneyReviewScreen', {
        method,
        amount,
        inputAmount: params.inputAmount,
        inputCurrency: params.inputCurrency,
        creditCurrency: params.creditCurrency,
        payableCurrency: params.payableCurrency,
        charge,
        payable,
        errorMessage,
      });
    },
    [amount, charge, method, navigation, params.creditCurrency, params.inputAmount, params.inputCurrency, params.payableCurrency, payable],
  );

  const routeToSuccess = useCallback(
    async (data: Record<string, any>) => {
      const nextBalance = Number(data?.new_balance);
      if (data?.new_balance !== undefined && data?.new_balance !== null && session?.user) {
        await updateSession({
          user: {
            ...session.user,
            balance: Number.isFinite(nextBalance) ? nextBalance : session.user.balance,
          },
        });
      }

      navigation.replace('AddMoneySuccessScreen', {
        amount: data?.transaction?.amount ?? amount,
        charge: Number(data?.transaction?.fee ?? charge),
        total_amount: data?.transaction?.amount ?? amount,
        final_amount: data?.transaction?.net_amount ?? amount,
        payable: Number(
          (
            Number(data?.transaction?.amount ?? amount) +
            Number(data?.transaction?.fee ?? charge)
          ).toFixed(2),
        ),
        trx: data?.transaction?.reference ?? data?.intent?.intent_id,
        status: data?.transaction?.status ?? data?.intent?.status ?? 'PROCESSING',
        created_at:
          data?.transaction?.created_at ?? data?.intent?.created_at ?? new Date().toISOString(),
        note: data?.transaction?.note ?? method?.name,
        reference: data?.transaction?.reference ?? data?.intent?.intent_id,
        new_balance: data?.new_balance,
        method,
      });
    },
    [amount, charge, method, navigation, session?.user, updateSession],
  );

  const confirmCheckout = useCallback(async () => {
    if (!intentId) {
      returnToReview('Add money intent is missing. Please try again.');
      return;
    }

    setIsConfirming(true);
    setError('');

    try {
      const data = await userService.confirmWalletAddMoneyIntent(intentId, {
        provider_reference: paymentIdRef.current || undefined,
      });

      await routeToSuccess(data ?? {});
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Unable to confirm the payment.');
      setError(message);
      handledCallbackRef.current = false;
      setIsConfirming(false);
      returnToReview(message);
      return;
    }
  }, [checkoutSessionId, intentId, returnToReview, routeToSuccess]);

  const handlePotentialCallback = useCallback(
    (url: string) => {
      if (handledCallbackRef.current) {
        return true;
      }

      const normalizedCallbackUrl = stripQueryAndHash(callbackUrl);
      const normalizedUrl = stripQueryAndHash(url);
      if (!normalizedCallbackUrl || !normalizedUrl || normalizedCallbackUrl !== normalizedUrl) {
        return false;
      }

      handledCallbackRef.current = true;
      paymentIdRef.current = readQueryParam(url, 'payment_id');
      const status = readQueryParam(url, 'status');
      if (isFailureStatus(status)) {
        returnToReview('Payment was cancelled or failed before completion.');
        return true;
      }

      void confirmCheckout();
      return true;
    },
    [callbackUrl, confirmCheckout, returnToReview],
  );

  const handleWebMessage = useCallback(
    (rawData: string) => {
      let payload: PaymentReturnMessage | null = null;
      try {
        payload = JSON.parse(rawData) as PaymentReturnMessage;
      } catch {
        return;
      }

      if (!payload || String(payload.source ?? '').trim() !== 'nyzen-payment-return') {
        return;
      }

      if (handledCallbackRef.current) {
        return;
      }

      handledCallbackRef.current = true;
      paymentIdRef.current = String(payload.payment_id ?? '').trim();
      const status = String(payload.status ?? '').trim();
      if (isFailureStatus(status)) {
        returnToReview('Payment was cancelled or failed before completion.');
        return;
      }

      void confirmCheckout();
    },
    [confirmCheckout, returnToReview],
  );

  if (!checkoutUrl) {
    return (
      <SafeAreaView style={styles.safe}>
        <TopBar
          title="Payment"
          subtitle="Instant payment"
          onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        />
        <View style={styles.stateWrap}>
          <Text style={styles.stateTitle}>Payment link missing</Text>
          <Text style={styles.stateText}>This payment session is incomplete. Start the add money flow again.</Text>
          <Button label="Back to Review" onPress={() => returnToReview('Payment link missing.')} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Payment"
        subtitle="Instant payment"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <View style={styles.container}>
        <WebView
          source={{ uri: checkoutUrl }}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          onMessage={(event) => handleWebMessage(String(event.nativeEvent?.data ?? ''))}
          onShouldStartLoadWithRequest={(request) => !handlePotentialCallback(request.url)}
          onNavigationStateChange={(state: any) => {
            handlePotentialCallback(state.url);
          }}
          renderLoading={() => (
            <View style={styles.loaderWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loaderText}>Opening instant payment...</Text>
            </View>
          )}
        />

        {isConfirming ? (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.overlayTitle}>Finalizing payment</Text>
            <Text style={styles.overlayText}>NyZen is verifying your payment status.</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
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
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loaderWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      backgroundColor: colors.background,
    },
    loaderText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
    },
    overlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(4,10,18,0.92)' : 'rgba(248,250,255,0.94)',
      paddingHorizontal: spacing.l,
      gap: spacing.s,
    },
    overlayTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
    },
    overlayText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
    },
    stateWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
      gap: spacing.s,
    },
    stateTitle: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.text,
    },
    stateText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.s,
    },
    errorBanner: {
      position: 'absolute',
      left: spacing.m,
      right: spacing.m,
      bottom: spacing.m,
      borderRadius: 14,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      backgroundColor: isDark ? 'rgba(127,29,29,0.92)' : '#FEE2E2',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(248,113,113,0.32)' : '#FCA5A5',
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: isDark ? '#FECACA' : '#991B1B',
    },
  });
