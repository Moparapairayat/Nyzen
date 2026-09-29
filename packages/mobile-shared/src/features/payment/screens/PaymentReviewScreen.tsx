import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { PageHeader, PinSheet, PromoCodeField, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { paymentApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { checkPromoCode, type AppliedPromo } from '../../../lib/money/promoCodes';
import { type CurrencyCode, formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { flagForCurrency } from '../../accounts/accountKit';
import { SlideToConfirm } from '../../../ui/SlideToConfirm';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type Merchant = {
  name: string;
  phone: string;
  username?: string;
};

/** Check a merchant payment before it goes: what's taken, any promo code, then slide and PIN. */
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
  // The balance chosen on the amount screen, else the one on show.
  const currency = String(route.params?.currency ?? getActiveCurrency()).toUpperCase() as CurrencyCode;

  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKey = useRef(`pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const rawAmount = Math.max(0, Number(amount) || 0);
  const discount = promo?.discount ?? 0;
  const fee = 0;
  const payable = Math.max(0, Number((rawAmount - discount).toFixed(2)));
  const total = Number((payable + fee).toFixed(2));
  const merchantDisplay = merchantIdentifier || merchant.phone || merchant.name;
  const money = (value: number) => formatCurrencyAmount(value, currency);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', String(session?.user?.id ?? 'guest'), 'payment-review'],
    queryFn: () => walletApi.getWalletSummary(),
  });
  const balance = useMemo(() => {
    const rows: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
    const row = rows.find((item) => String(item?.currency ?? '').toUpperCase() === currency);
    return row ? Number(row?.available_balance ?? row?.balance ?? 0) || 0 : null;
  }, [summaryQuery.data?.wallets, currency]);

  const blocked = rawAmount <= 0 || !merchantIdentifier || submitting;

  const pay = async (pin: string) => {
    setSubmitting(true);
    setPinError(null);
    try {
      const response = await paymentApi.createWalletPayment(
        {
          recipient: merchantIdentifier,
          merchant: merchantDisplay,
          amount: rawAmount,
          pin,
          reference: reference || undefined,
          note: note || undefined,
          currency,
          coupon_id: promo?.couponId,
          coupon_code: promo?.code,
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
        coupon_code: payment?.coupon?.coupon_code ?? promo?.code,
        coupon_discount: payment?.coupon?.coupon_discount ?? (discount > 0 ? discount : undefined),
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
  if (promo) {
    rows.push({ label: `Promo ${promo.code}`, value: `−${money(discount)}`, tone: 'save' });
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

        <View style={styles.promo}>
          <PromoCodeField
            value={promo}
            currency={currency}
            disabled={submitting}
            onChange={setPromo}
            onApply={(code) => checkPromoCode('payment', code, { amount: rawAmount, merchant: merchantDisplay })}
          />
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.s }]}>
        <SlideToConfirm
          label={submitting ? 'Paying…' : `Slide to pay ${money(total)}`}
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
    promo: {
      marginTop: spacing.m,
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
