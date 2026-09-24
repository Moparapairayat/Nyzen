import React, { useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  ReceiptActions,
  SuccessDetailsCard,
  UserAvatar,
  buildSuccessDetails,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { type CurrencyCode, formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const positive = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

/** The payment went through: a celebratory check, what was paid and saved, and the receipt. */
export function PaymentSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};

  const currency = String(params.currency ?? getActiveCurrency()).toUpperCase() as CurrencyCode;
  const money = (value: number) => formatCurrencyAmount(value, currency);
  const reference = String(params.trx ?? params.reference ?? params.transaction_id ?? '').trim();
  const merchantName = String(params.merchant ?? params.recipient ?? 'Merchant');
  const couponCode = String(params.coupon_code ?? params?.coupon?.coupon_code ?? '').trim();
  const saved = positive(params.coupon_discount ?? params.discount ?? params?.coupon?.coupon_discount);
  const original = positive(params.original_amount ?? params.total_amount ?? params.amount);
  const paid = positive(params.payable ?? params.final_amount ?? params.amount) || original;
  const newBalance = typeof params.new_balance === 'number' ? params.new_balance : null;

  const details = buildSuccessDetails(params, currency, [
    ...(couponCode ? [{ label: 'Coupon', value: couponCode }] : []),
    ...(saved > 0 ? [{ label: 'Coupon Discount', value: money(saved) }] : []),
  ]);

  const appear = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    haptics.success();
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 5, tension: 70 }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ripple, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ripple, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(500),
      ]),
      { iterations: 3 },
    );
    loop.start();
    return () => loop.stop();
  }, [appear, ripple]);

  const goHome = () => navigation.navigate('DashboardScreen');

  // The payment is done; back leaves it rather than stepping into the finished review.
  const goHomeRef = useRef(goHome);
  goHomeRef.current = goHome;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goHomeRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const payAgain = () => {
    const merchant = params.merchantInfo;
    if (merchant && params.merchantIdentifier) {
      navigation.navigate('PaymentAmountScreen', {
        merchant,
        merchantIdentifier: params.merchantIdentifier,
        currency,
      });
    } else {
      navigation.navigate('PaymentScreen');
    }
  };

  const renderAction = (icon: AppIconName, label: string, onPress: () => void, busy?: boolean) => (
    <Pressable
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.actionCircle}>
        {busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <AppIcon name={icon} size={22} color={colors.primary} />
        )}
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );

  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });
  const badgeScale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.badgeWrap}>
            <AnimatedView
              pointerEvents="none"
              style={[styles.ripple, { opacity: rippleOpacity, transform: [{ scale: rippleScale }] }]}
            />
            <AnimatedView style={[styles.badgeHalo, { opacity: appear, transform: [{ scale: badgeScale }] }]}>
              <View style={styles.badge}>
                <AppIcon name="check" size={36} color={colors.white} weight="bold" />
              </View>
            </AnimatedView>
          </View>

          <Text style={styles.title}>Payment sent</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {money(paid)}
          </Text>

          <View style={styles.toChip}>
            <UserAvatar name={merchantName} size={26} imageSize={26} preferInitials />
            <Text style={styles.toText} numberOfLines={1}>
              to <Text style={styles.toName}>{merchantName}</Text>
            </Text>
          </View>

          {saved > 0 ? (
            <View style={styles.savedPill}>
              <AppIcon name="tag" size={13} color={colors.success} weight="fill" />
              <Text style={styles.savedText}>
                You saved {money(saved)}
                {couponCode ? ` with ${couponCode}` : ''}
                {original > paid ? ` · was ${money(original)}` : ''}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          <ReceiptActions
            details={details}
            receiptTitle="Payment receipt"
            filePrefix="nyzen-payment"
            transactionReference={reference}
            renderTrigger={({ share, busy }) => renderAction('share', 'Receipt', share, busy)}
          />
          {reference
            ? renderAction('statement', 'Details', () =>
                navigation.navigate('TransactionDetailsScreen', { txReference: reference, preferRemoteDetails: true }),
              )
            : null}
          {renderAction('payment', 'Pay again', payAgain)}
        </View>

        {newBalance !== null ? (
          <View style={styles.balance}>
            <Text style={styles.balanceLabel}>{currency} balance now</Text>
            <Text style={styles.balanceValue}>{money(newBalance)}</Text>
          </View>
        ) : null}

        <SuccessDetailsCard details={details} />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.s }]}>
        <ActionButton label="Done" onPress={goHome} />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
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
      opacity: 0.75,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.xl,
    },
    badgeWrap: {
      width: 112,
      height: 112,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ripple: {
      position: 'absolute',
      width: 84,
      height: 84,
      borderRadius: 42,
      borderWidth: 2,
      borderColor: colors.success,
    },
    badgeHalo: {
      width: 104,
      height: 104,
      borderRadius: 52,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8',
    },
    badge: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
    title: {
      marginTop: spacing.m,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    amount: {
      marginTop: 2,
      fontSize: 42,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    toChip: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '90%',
      paddingLeft: 4,
      paddingRight: 12,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
      flexShrink: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    toName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    savedPill: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    savedText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    actions: {
      marginTop: spacing.l,
      marginBottom: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xl,
    },
    action: {
      alignItems: 'center',
      width: 72,
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    balance: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    balanceLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    balanceValue: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
    },
  });
