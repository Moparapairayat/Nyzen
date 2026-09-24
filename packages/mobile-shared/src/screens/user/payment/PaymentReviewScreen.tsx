import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PageHeader, PinSheet, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { type CurrencyCode, formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { flagForCurrency } from '../accounts/accountKit';
import { SlideToConfirm } from '../send-money/SendMoneyReviewScreen';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type Merchant = {
  name: string;
  phone: string;
  username?: string;
};

type SelectedCoupon = {
  id: string;
  code: string;
  title: string;
  minSpend?: string;
};

/** Check a merchant payment before it goes: what's taken, the coupon saving, then slide and PIN. */
export function PaymentReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const merchant: Merchant = route.params?.merchant ?? { name: 'Merchant', phone: '' };
  const merchantIdentifier: string = route.params?.merchantIdentifier ?? merchant.phone;
  const handle = merchant.username ? `@${merchant.username}` : merchant.phone;
  const amount: string = route.params?.amount ?? '0';
  const reference: string = route.params?.reference ?? '';
  const note: string = route.params?.note ?? '';
  const routeCoupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend ? String(route.params.coupon.minSpend) : undefined,
      }
    : null;
  // The balance chosen on the amount screen, else the one on show.
  const currency = String(route.params?.currency ?? getActiveCurrency()).toUpperCase() as CurrencyCode;

  const [coupon, setCoupon] = useState<SelectedCoupon | null>(routeCoupon);
  const [discount, setDiscount] = useState(0);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKey = useRef(`pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const rawAmount = Math.max(0, Number(amount) || 0);
  const fee = 0;
  const payable = Math.max(0, Number((rawAmount - discount).toFixed(2)));
  const total = Number((payable + fee).toFixed(2));
  const merchantDisplay = merchantIdentifier || merchant.phone || merchant.name;
  const money = (value: number) => formatCurrencyAmount(value, currency);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', String(session?.user?.id ?? 'guest'), 'payment-review'],
    queryFn: () => userService.getWalletSummary(),
  });
  const balance = useMemo(() => {
    const rows: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
    const row = rows.find((item) => String(item?.currency ?? '').toUpperCase() === currency);
    return row ? Number(row?.available_balance ?? row?.balance ?? 0) || 0 : null;
  }, [summaryQuery.data?.wallets, currency]);

  // The coupon's saving is checked with the server before paying.
  useEffect(() => {
    let active = true;
    setDiscount(0);
    setCouponError(null);
    if (!coupon?.id || rawAmount <= 0) {
      setCheckingCoupon(false);
      return undefined;
    }
    setCheckingCoupon(true);
    userService
      .applyBenefitCoupon(coupon.id, {
        amount: rawAmount,
        merchant: merchantDisplay,
        note: `preview:${coupon.code}`,
        preview: true,
      })
      .then((preview: any) => {
        if (!active) return;
        const value = Number(preview?.coupon?.discount_amount ?? preview?.coupon_discount ?? 0);
        if (Number.isFinite(value) && value > 0) setDiscount(value);
        else setCouponError(`${coupon.code} doesn't give a discount on this payment.`);
      })
      .catch((error: any) => {
        if (active) setCouponError(extractApiErrorMessage(error, `${coupon.code} can't be used for this payment.`));
      })
      .finally(() => {
        if (active) setCheckingCoupon(false);
      });
    return () => {
      active = false;
    };
  }, [coupon, rawAmount, merchantDisplay]);

  const blocked = rawAmount <= 0 || !merchantIdentifier || checkingCoupon || Boolean(couponError) || submitting;

  const pay = async (pin: string) => {
    setSubmitting(true);
    setPinError(null);
    try {
      const response = await userService.createWalletPayment(
        {
          merchant: merchantDisplay,
          amount: rawAmount,
          pin,
          reference: reference || undefined,
          note: note || undefined,
          currency,
          coupon_id: coupon ? coupon.id : undefined,
          coupon_code: coupon ? coupon.code : undefined,
        },
        idempotencyKey.current,
      );
      haptics.success();
      setPinOpen(false);
      const payment = response?.wallet?.payment ?? response?.payment ?? {};
      const transaction = response?.wallet?.transaction ?? response?.transaction ?? {};
      const newBalance = response?.wallet?.new_balance ?? response?.new_balance;
      if (typeof newBalance === 'number' && session?.user) {
        await updateSession({ user: { ...session.user, balance: newBalance } });
      }
      navigation.replace('PaymentSuccessScreen', {
        amount: payment.amount ?? rawAmount,
        payable: payment.net_amount ?? payable,
        charge: payment.fee ?? fee,
        total_amount: rawAmount,
        final_amount: payment.net_amount ?? payable,
        trx: transaction.reference ?? payment.payment_id,
        status: payment.status ?? 'COMPLETED',
        created_at: payment.created_at ?? transaction.created_at ?? new Date().toISOString(),
        note: payment.note ?? note ?? undefined,
        reference: payment.reference ?? reference ?? undefined,
        recipient: merchant.name,
        merchant: merchant.name,
        merchantInfo: merchant,
        merchantIdentifier,
        new_balance: newBalance,
        currency,
        method: 'Merchant Payment',
        transactionType: 'Payment',
        coupon_code: payment?.coupon?.coupon_code,
        coupon_discount: payment?.coupon?.coupon_discount,
        original_amount: rawAmount,
      });
    } catch (error: any) {
      haptics.error();
      setPinError(extractApiErrorMessage(error, 'Payment failed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const rows: Array<{ label: string; value: string; tone?: 'save' | 'free'; icon?: AppIconName }> = [
    { label: 'Amount', value: money(rawAmount) },
  ];
  if (coupon && !couponError) {
    rows.push({
      label: `Coupon ${coupon.code}`,
      value: checkingCoupon ? 'Checking…' : `−${money(discount)}`,
      tone: 'save',
    });
  }
  rows.push({ label: 'Fee', value: fee > 0 ? money(fee) : 'Free', tone: fee > 0 ? undefined : 'free' });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <PageHeader title="Review payment" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <UserAvatar name={merchant.name} size={64} />
          <Text style={styles.heroLabel}>You're paying</Text>
          <Text style={styles.heroName} numberOfLines={1}>
            {merchant.name}
          </Text>
          {handle ? <Text style={styles.heroHandle}>{handle}</Text> : null}
          <View style={styles.totalRow}>
            {discount > 0 ? <Text style={styles.struck}>{money(rawAmount)}</Text> : null}
            <Text style={styles.total} numberOfLines={1} adjustsFontSizeToFit>
              {money(total)}
            </Text>
          </View>
          {discount > 0 ? (
            <View style={styles.savePill}>
              <AppIcon name="tag" size={12} color={colors.success} weight="fill" />
              <Text style={styles.saveText}>You save {money(discount)}</Text>
            </View>
          ) : null}
        </View>

        {couponError && coupon ? (
          <View style={styles.warn}>
            <View style={styles.warnHead}>
              <AppIcon name="warning" size={16} color={isDark ? colors.accent : '#8A5A00'} weight="fill" />
              <Text style={styles.warnText}>{couponError}</Text>
            </View>
            <View style={styles.warnActions}>
              <Pressable
                style={styles.warnPrimary}
                onPress={() => {
                  haptics.select();
                  setCoupon(null);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.warnPrimaryText}>Pay without coupon</Text>
              </Pressable>
              <Pressable style={styles.warnSecondary} onPress={() => navigation.goBack()} accessibilityRole="button">
                <Text style={styles.warnSecondaryText}>Change amount</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.receipt}>
          {rows.map((row) => (
            <View key={row.label} style={styles.row}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text
                style={[styles.rowValue, row.tone === 'save' && styles.rowSave, row.tone === 'free' && styles.rowFree]}
              >
                {row.value}
              </Text>
            </View>
          ))}
          <View style={styles.rule} />
          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{money(total)}</Text>
          </View>

          <View style={styles.from}>
            <Text style={styles.fromFlag}>{flagForCurrency(currency)}</Text>
            <View style={styles.flex}>
              <Text style={styles.fromTitle}>Paid from your {currency} balance</Text>
              {balance !== null ? (
                <Text style={styles.fromBody}>Balance after {money(Math.max(0, balance - total))}</Text>
              ) : summaryQuery.isLoading ? (
                <ActivityIndicator size="small" color={colors.muted} style={styles.fromSpinner} />
              ) : null}
            </View>
          </View>

          {reference ? (
            <View style={styles.extra}>
              <AppIcon name="file" size={15} color={colors.muted} />
              <Text style={styles.extraText} numberOfLines={2}>
                {reference}
              </Text>
            </View>
          ) : null}
          {note ? (
            <View style={styles.extra}>
              <AppIcon name="chat" size={15} color={colors.muted} />
              <Text style={styles.extraText} numberOfLines={3}>
                {note}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.s }]}>
        <SlideToConfirm
          label={submitting ? 'Paying…' : checkingCoupon ? 'Checking coupon…' : `Slide to pay ${money(total)}`}
          disabled={blocked}
          colors={colors}
          onComplete={() => {
            haptics.select();
            setPinError(null);
            setPinOpen(true);
          }}
        />
        <View style={styles.secure}>
          <AppIcon name="lock" size={12} color={colors.muted} />
          <Text style={styles.secureText}>Protected by your PIN</Text>
        </View>
      </View>

      <PinSheet
        visible={pinOpen}
        title="Confirm payment"
        summary={`${money(total)} → ${merchant.name}`}
        icon="payment"
        busy={submitting}
        error={pinError}
        onClose={() => (submitting ? undefined : setPinOpen(false))}
        onSubmit={(pin) => void pay(pin)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    heroLabel: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    heroName: {
      marginTop: 2,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    heroHandle: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    totalRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: spacing.s,
    },
    struck: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    total: {
      fontSize: 40,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    savePill: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    saveText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    warn: {
      marginBottom: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
    },
    warnHead: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    warnText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    warnActions: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      gap: spacing.s,
    },
    warnPrimary: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    warnPrimaryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    warnSecondary: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
    },
    warnSecondaryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    receipt: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowSave: {
      color: colors.success,
    },
    rowFree: {
      color: colors.success,
    },
    rule: {
      marginVertical: spacing.xs,
      borderTopWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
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
    from: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    fromFlag: {
      fontSize: 24,
    },
    fromTitle: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    fromBody: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    fromSpinner: {
      alignSelf: 'flex-start',
      marginTop: 2,
    },
    extra: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    extraText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
    },
    secure: {
      marginTop: spacing.s,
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
