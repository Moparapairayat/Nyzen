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
import { formatPhone } from './airtimeCatalog';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

/** Recharge, done: sent to the operator, where it stands, and a receipt. */
export function AirtimeRechargeSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};
  const appear = useRef(new Animated.Value(0)).current;
  const queryClient = useQueryClient();

  const walletCurrency = (String(params.walletCurrency ?? '') || getActiveCurrency()) as any;
  const amount = Number(params.amount ?? 0) || 0;
  const charge = Number(params.charge ?? 0) || 0;
  const phone = String(params.phone ?? '');
  const operatorName = String(params.operatorName ?? 'the operator');
  const reference = String(params.reference ?? '').trim();
  const delivered = /complet|success|deliver/i.test(String(params.status ?? ''));
  const deliveredAmount = Number(params.deliveredAmount ?? 0) || 0;
  const deliveredCurrency = String(params.deliveredCurrency ?? '').toUpperCase();

  // The number now belongs in the recent list.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ['airtime-recents'] });
  }, [queryClient]);

  useEffect(() => {
    haptics.success();
  }, []);

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
  }, [appear]);

  const goHome = useCallback(() => navigation.reset({ index: 0, routes: [{ name: 'DashboardScreen' }] }), [navigation]);

  // Back leaves the finished recharge for Home, not the review it came from.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => sub.remove();
    }, [goHome]),
  );

  const steps = [
    { label: 'Paid from your wallet', description: formatCurrencyAmount(amount + charge, walletCurrency), done: true },
    {
      label: `Sent to ${operatorName}`,
      description: params.providerStatus ? String(params.providerStatus) : '',
      done: true,
    },
    {
      label: 'Delivered to the number',
      description: delivered
        ? deliveredAmount && deliveredCurrency
          ? `${formatCurrencyAmount(deliveredAmount, deliveredCurrency as any)} added`
          : 'The operator has confirmed it'
        : 'Usually within a minute',
      done: delivered,
    },
  ];

  const receipt = buildSuccessDetails(
    {
      ...params,
      amount: formatCurrencyAmount(amount, walletCurrency),
      charge: formatCurrencyAmount(charge, walletCurrency),
      total_amount: formatCurrencyAmount(amount + charge, walletCurrency),
      final_amount: formatCurrencyAmount(amount, walletCurrency),
      reference,
      account: phone,
      recipient: formatPhone(phone, params.callingCode),
      method: operatorName,
      transactionType: 'Mobile recharge',
      status: params.statusText ?? 'Processing',
      created_at: params.created_at,
      note: params.packDescription ? String(params.packDescription) : undefined,
    },
    String(walletCurrency),
    [
      { label: 'Mobile number', value: formatPhone(phone, params.callingCode) },
      { label: 'Operator', value: operatorName },
      ...(params.countryName ? [{ label: 'Country', value: String(params.countryName) }] : []),
      ...(deliveredAmount && deliveredCurrency
        ? [{ label: 'Delivered', value: formatCurrencyAmount(deliveredAmount, deliveredCurrency as any) }]
        : []),
    ],
  );

  const rows = [
    {
      label: 'Paid from',
      value: `${String(walletCurrency)} balance · ${formatCurrencyAmount(amount + charge, walletCurrency)}`,
    },
    { label: 'Fee', value: formatCurrencyAmount(charge, walletCurrency), free: charge <= 0 },
    ...(params.packDescription ? [{ label: 'Plan', value: String(params.packDescription) }] : []),
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <AnimatedView
            style={[
              styles.badge,
              delivered ? styles.badgeDone : styles.badgeSent,
              {
                opacity: appear,
                transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
              },
            ]}
          >
            <AppIcon name={delivered ? 'check' : 'send'} size={32} color="#FFFFFF" weight="bold" />
          </AnimatedView>
          <Text style={styles.title}>{delivered ? 'Recharge delivered' : 'Recharge sent'}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrencyAmount(amount, walletCurrency)}
          </Text>
          <View style={styles.to}>
            <ProviderMark name={operatorName} imageUrl={params.operatorLogo} size={28} />
            <Text style={styles.toText} numberOfLines={1}>
              {formatPhone(phone, params.callingCode)} · {operatorName}
            </Text>
          </View>
          {!delivered ? (
            <Text style={styles.sub}>Top-ups usually arrive within a minute. We'll let you know when it lands.</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          {steps.map((step, index) => (
            <View key={step.label} style={styles.step}>
              <View style={styles.stepRail}>
                <View style={[styles.stepDot, step.done ? styles.stepDone : styles.stepActive]}>
                  {step.done ? <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" /> : null}
                </View>
                {index < steps.length - 1 ? <View style={[styles.stepLine, step.done && styles.stepLineDone]} /> : null}
              </View>
              <View style={styles.stepText}>
                <Text style={styles.stepLabel}>{step.label}</Text>
                {step.description ? <Text style={styles.stepBody}>{step.description}</Text> : null}
              </View>
            </View>
          ))}
        </View>

        <DetailCard style={styles.details} rows={rows} />

        <ReceiptActions
          details={receipt}
          receiptTitle="Recharge receipt"
          filePrefix="nyzen-recharge"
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
            navigation.reset({ index: 1, routes: [{ name: 'DashboardScreen' }, { name: 'AirtimeRechargeScreen' }] })
          }
          accessibilityRole="button"
        >
          <Text style={styles.againText}>Recharge another number</Text>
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
