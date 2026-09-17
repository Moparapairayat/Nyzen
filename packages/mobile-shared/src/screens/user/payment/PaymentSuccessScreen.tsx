import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

export function PaymentSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transactionReference = String(
    (params as any).reference ?? (params as any).trx ?? (params as any).transaction_id ?? '',
  ).trim();
  const amount: string = params.amount ?? '0';
  const activeCurrency = getActiveCurrency();
  const formattedAmount = formatCurrencyAmount(amount, activeCurrency);

  const couponCode = String(params.coupon_code ?? params?.coupon?.coupon_code ?? '').trim();
  const parsedCouponDiscount = Number(
    params.coupon_discount ?? params.discount ?? params?.coupon?.coupon_discount ?? 0,
  );
  const couponDiscount =
    Number.isFinite(parsedCouponDiscount) && parsedCouponDiscount > 0 ? parsedCouponDiscount : 0;

  const offerTitle = String(params.offer_title ?? params?.offer?.offer_title ?? '').trim();
  const offerCode = String(params.offer_code ?? params?.offer?.offer_code ?? '').trim();
  const parsedOfferDiscount = Number(params.offer_discount ?? params?.offer?.offer_discount ?? 0);
  const offerDiscount =
    Number.isFinite(parsedOfferDiscount) && parsedOfferDiscount > 0 ? parsedOfferDiscount : 0;

  const parsedOriginalAmount = Number(params.original_amount ?? params.total_amount ?? params.amount ?? 0);
  const originalAmount =
    Number.isFinite(parsedOriginalAmount) && parsedOriginalAmount > 0 ? parsedOriginalAmount : 0;
  const parsedFinalAmount = Number(params.payable ?? params.final_amount ?? params.amount ?? 0);
  const finalAmount = Number.isFinite(parsedFinalAmount) && parsedFinalAmount > 0 ? parsedFinalAmount : 0;

  const hasCouponSummary = Boolean(couponCode) || couponDiscount > 0;
  const hasOfferSummary = Boolean(offerTitle || offerCode) || offerDiscount > 0;
  const details = buildSuccessDetails(params, activeCurrency, [
    ...(offerTitle ? [{ label: 'Offer', value: offerTitle }] : []),
    ...(offerCode ? [{ label: 'Offer Code', value: offerCode }] : []),
    ...(offerDiscount > 0
      ? [{ label: 'Offer Discount', value: formatCurrencyAmount(offerDiscount, activeCurrency) }]
      : []),
    ...(couponCode ? [{ label: 'Coupon', value: couponCode }] : []),
    ...(couponDiscount > 0
      ? [{ label: 'Coupon Discount', value: formatCurrencyAmount(couponDiscount, activeCurrency) }]
      : []),
  ]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Payment"
        subtitle="Success"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Ionicons name="checkmark-circle" size={64} color={colors.success} />
        </View>
        <Text style={styles.title}>Payment Successful</Text>
        <Text style={styles.subtitle}>{formattedAmount} has been paid successfully.</Text>

        {hasOfferSummary ? (
          <View style={styles.couponSummary}>
            <View style={styles.couponBadge}>
              <Ionicons name="gift-outline" size={14} color={colors.success} />
              <Text style={styles.couponBadgeText}>
                {offerCode ? `Offer ${offerCode}` : 'Offer applied'}
              </Text>
            </View>
            {offerTitle ? <Text style={styles.couponSaving}>{offerTitle}</Text> : null}
            {offerDiscount > 0 ? (
              <Text style={styles.couponMeta}>
                You saved {formatCurrencyAmount(offerDiscount, activeCurrency)}
              </Text>
            ) : null}
            {originalAmount > 0 && finalAmount > 0 && originalAmount > finalAmount ? (
              <Text style={styles.couponMeta}>
                {formatCurrencyAmount(originalAmount, activeCurrency)} to{' '}
                {formatCurrencyAmount(finalAmount, activeCurrency)}
              </Text>
            ) : null}
          </View>
        ) : hasCouponSummary ? (
          <View style={styles.couponSummary}>
            <View style={styles.couponBadge}>
              <Ionicons name="pricetag-outline" size={14} color={colors.success} />
              <Text style={styles.couponBadgeText}>
                {couponCode ? `Coupon ${couponCode}` : 'Coupon applied'}
              </Text>
            </View>
            {couponDiscount > 0 ? (
              <Text style={styles.couponSaving}>
                You saved {formatCurrencyAmount(couponDiscount, activeCurrency)}
              </Text>
            ) : null}
            {originalAmount > 0 && finalAmount > 0 && originalAmount > finalAmount ? (
              <Text style={styles.couponMeta}>
                {formatCurrencyAmount(originalAmount, activeCurrency)} to{' '}
                {formatCurrencyAmount(finalAmount, activeCurrency)}
              </Text>
            ) : null}
          </View>
        ) : null}

        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button label="Go to Dashboard" onPress={() => navigation.navigate('DashboardScreen')} />
          <Button label="Pay Again" variant="secondary" onPress={() => navigation.navigate('PaymentScreen')} />
        </View>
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
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.l,
    },
    couponSummary: {
      width: '100%',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(34,197,94,0.4)' : 'rgba(22,163,74,0.25)',
      backgroundColor: isDark ? 'rgba(34,197,94,0.12)' : 'rgba(22,163,74,0.08)',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      marginBottom: spacing.s,
      gap: spacing.xs,
    },
    couponBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      alignSelf: 'flex-start',
      borderRadius: 999,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(74,222,128,0.5)' : 'rgba(22,163,74,0.28)',
      backgroundColor: isDark ? 'rgba(15,118,110,0.24)' : 'rgba(16,185,129,0.16)',
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
    },
    couponBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.success,
    },
    couponSaving: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.success,
    },
    couponMeta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
