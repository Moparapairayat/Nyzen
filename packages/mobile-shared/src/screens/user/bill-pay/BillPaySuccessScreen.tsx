import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  DetailCard,
  ProviderMark,
  ReceiptActions,
  buildSuccessDetails,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { maskAccount } from './billPayCatalog';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Step = { label: string; description: string; state: 'done' | 'active' | 'todo' };

function readTimeline(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => {
      const state = String(item?.state ?? '').toLowerCase();
      return {
        label: String(item?.label ?? '').trim() || 'Update',
        description: String(item?.description ?? '').trim(),
        state: state === 'done' ? 'done' : state === 'active' ? 'active' : 'todo',
      };
    });
}

function monthLabel(value?: string) {
  const [year, month] = String(value ?? '')
    .split('-')
    .map(Number);
  if (!year || !month) return value ?? '';
  return new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/** Pay bills, done: sent to the biller, where it stands, and a receipt. */
export function BillPaySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};
  const appear = useRef(new Animated.Value(0)).current;
  const queryClient = useQueryClient();

  const payoutCurrency = String(params.payoutCurrency ?? 'BDT').toUpperCase() || 'BDT';
  const debitCurrency = String(params.walletDebitCurrency ?? getActiveCurrency()).toUpperCase();
  const amount = Number(params.amount ?? 0);
  const debit = Number(params.walletDebitAmount ?? amount);
  const charge = Number(params.charge ?? 0);
  const reference = String(params.reference ?? '').trim();
  const billerName = String(params.billerName ?? 'the biller');
  const paid = /complet|success|paid/i.test(String(params.status ?? ''));
  const timeline = readTimeline(params.timeline);

  // The paid biller is now saved; fetch the list again for next time.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['wallet-bill-pay-catalog'] });
  }, [queryClient]);

  useEffect(() => {
    haptics.success();
  }, []);

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
  }, [appear]);

  const goHome = useCallback(() => navigation.reset({ index: 0, routes: [{ name: 'DashboardScreen' }] }), [navigation]);

  // Back leaves the finished payment for Home, not the review it came from.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => sub.remove();
    }, [goHome]),
  );

  const receipt = buildSuccessDetails(
    {
      ...params,
      amount: formatCurrencyAmount(debit, debitCurrency as any),
      charge: formatCurrencyAmount(charge, debitCurrency as any),
      total_amount: formatCurrencyAmount(debit, debitCurrency as any),
      final_amount: formatCurrencyAmount(amount, payoutCurrency as any),
      reference,
      account: params.accountNumber,
      method: billerName,
      transactionType: 'Bill payment',
      status: params.statusText ?? 'Processing',
      created_at: params.created_at,
      note: params.billingMonth ? `Billing month: ${monthLabel(params.billingMonth)}` : undefined,
    },
    debitCurrency,
    [
      { label: 'Bill amount', value: formatCurrencyAmount(amount, payoutCurrency as any) },
      { label: 'Paid from wallet', value: formatCurrencyAmount(debit, debitCurrency as any) },
      ...(params.customerName ? [{ label: 'Name on the bill', value: String(params.customerName) }] : []),
    ],
  );

  const rows = [
    { label: 'Paid from', value: `${debitCurrency} balance · ${formatCurrencyAmount(debit, debitCurrency as any)}` },
    { label: 'Fee', value: formatCurrencyAmount(charge, debitCurrency as any), free: charge <= 0 },
    ...(params.billingMonth ? [{ label: 'Billing month', value: monthLabel(params.billingMonth) }] : []),
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <AnimatedView
            style={[
              styles.badge,
              paid ? styles.badgeDone : styles.badgeSent,
              {
                opacity: appear,
                transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
              },
            ]}
          >
            <AppIcon name={paid ? 'check' : 'send'} size={32} color="#FFFFFF" weight="bold" />
          </AnimatedView>
          <Text style={styles.title}>{paid ? 'Bill paid' : 'Payment sent'}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrencyAmount(amount, payoutCurrency as any)}
          </Text>
          <View style={styles.to}>
            <ProviderMark name={billerName} imageUrl={params.billerLogo} size={28} />
            <Text style={styles.toText} numberOfLines={1}>
              {billerName}
              {params.accountNumber ? ` · ${maskAccount(String(params.accountNumber))}` : ''}
            </Text>
          </View>
          {!paid ? (
            <Text style={styles.sub}>
              {String(params.settlementEta ?? 'Usually paid within 30 minutes')}. We'll let you know when {billerName}{' '}
              confirms it.
            </Text>
          ) : null}
        </View>

        {timeline.length ? (
          <View style={styles.card}>
            {timeline.map((step, index) => (
              <View key={`${step.label}-${index}`} style={styles.step}>
                <View style={styles.stepRail}>
                  <View
                    style={[
                      styles.stepDot,
                      step.state === 'done' && styles.stepDone,
                      step.state === 'active' && styles.stepActive,
                    ]}
                  >
                    {step.state === 'done' ? <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" /> : null}
                  </View>
                  {index < timeline.length - 1 ? (
                    <View style={[styles.stepLine, step.state === 'done' && styles.stepLineDone]} />
                  ) : null}
                </View>
                <View style={styles.stepText}>
                  <Text style={[styles.stepLabel, step.state === 'todo' && styles.stepLabelTodo]}>{step.label}</Text>
                  {step.state !== 'todo' && step.description ? (
                    <Text style={styles.stepBody}>{step.description}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <DetailCard style={styles.details} rows={rows} />

        <ReceiptActions
          details={receipt}
          receiptTitle="Bill payment receipt"
          filePrefix="nyzen-bill"
          transactionReference={reference}
          renderTrigger={({ share, busy }) => (
            <Pressable
              style={({ pressed }) => [styles.share, pressed && styles.pressed]}
              onPress={share}
              disabled={busy}
              accessibilityRole="button"
            >
              <AppIcon name="share" size={18} color={colors.primary} />
              <Text style={styles.shareText}>{busy ? 'Preparing receipt…' : 'Share receipt'}</Text>
            </Pressable>
          )}
        />
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton label="Done" onPress={goHome} />
        <Pressable
          style={styles.again}
          onPress={() =>
            navigation.reset({ index: 1, routes: [{ name: 'DashboardScreen' }, { name: 'BillPayScreen' }] })
          }
          accessibilityRole="button"
        >
          <Text style={styles.againText}>Pay another bill</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    pressed: {
      opacity: 0.85,
    },
    hero: {
      marginTop: spacing.xl,
      marginBottom: spacing.l,
      alignItems: 'center',
    },
    badge: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeDone: {
      backgroundColor: colors.success,
    },
    badgeSent: {
      backgroundColor: colors.primary,
    },
    title: {
      marginTop: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      marginTop: 4,
      fontSize: 40,
      lineHeight: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    to: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '100%',
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sub: {
      marginTop: spacing.s + 2,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    card: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    stepRail: {
      width: 20,
      alignItems: 'center',
    },
    stepDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    stepDone: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    stepActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: 16,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    stepLineDone: {
      backgroundColor: colors.success,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.s + 4,
    },
    stepLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepLabelTodo: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    details: {
      marginTop: spacing.m,
    },
    share: {
      marginTop: spacing.m,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: 25,
      backgroundColor: colors.primarySoft,
    },
    shareText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    again: {
      alignSelf: 'center',
      marginTop: spacing.s + 4,
      paddingVertical: spacing.xs,
    },
    againText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
