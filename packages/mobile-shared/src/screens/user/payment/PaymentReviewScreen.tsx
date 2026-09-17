import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Merchant = {
  name: string;
  phone: string;
};

type SelectedCoupon = {
  id: string;
  code: string;
  title: string;
  minSpend?: string;
};

type SelectedOffer = {
  id: string;
  title: string;
  badge?: string;
  reward?: string;
  minSpend?: string;
  claim_code?: string;
  code?: string;
};

export function PaymentReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const merchant: Merchant = route.params?.merchant ?? { name: 'Merchant', phone: '' };
  const merchantIdentifier: string = route.params?.merchantIdentifier ?? merchant.phone;
  const amount: string = route.params?.amount ?? '0';
  const reference: string = route.params?.reference ?? '';
  const note: string = route.params?.note ?? '';
  const selectedCoupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend ? String(route.params.coupon.minSpend) : undefined,
      }
    : null;
  const selectedOffer: SelectedOffer | null = route.params?.offer
    ? {
        id: String(route.params.offer.id ?? ''),
        title: String(route.params.offer.title ?? route.params.offer.heading ?? ''),
        badge: route.params.offer.badge ? String(route.params.offer.badge) : undefined,
        reward: route.params.offer.reward ? String(route.params.offer.reward) : undefined,
        minSpend: route.params.offer.minSpend ? String(route.params.offer.minSpend) : undefined,
        claim_code: route.params.offer.claim_code ? String(route.params.offer.claim_code) : undefined,
        code: route.params.offer.code ? String(route.params.offer.code) : undefined,
      }
    : null;
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountCode, setDiscountCode] = useState('');
  const [discountLabel, setDiscountLabel] = useState<string | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [isCheckingDiscount, setIsCheckingDiscount] = useState(false);
  const activeCurrency = getActiveCurrency();
  const paymentIdempotencyKeyRef = useRef(`pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const rawAmount = useMemo(() => {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return parsed;
  }, [amount]);
  const fee = 0;
  const payableAmount = useMemo(
    () => Math.max(0, Number((rawAmount - discountAmount).toFixed(2))),
    [rawAmount, discountAmount],
  );
  const total = useMemo(() => Number((payableAmount + fee).toFixed(2)), [payableAmount]);
  const merchantDisplay = merchantIdentifier || merchant.phone || merchant.name;

  useEffect(() => {
    let active = true;
    const previewDiscount = async () => {
      setDiscountAmount(0);
      setDiscountCode('');
      setDiscountLabel(null);
      setDiscountError(null);

      if (rawAmount <= 0) return;

      try {
        setIsCheckingDiscount(true);
        if (selectedOffer?.id) {
          const preview = await userService.previewBenefitOffer(selectedOffer.id, {
            amount: rawAmount,
            merchant: merchantDisplay,
            currency: activeCurrency,
          });
          if (!active) return;
          const discount = Number(preview?.preview?.discount_amount ?? 0);
          setDiscountAmount(Number.isFinite(discount) && discount > 0 ? discount : 0);
          setDiscountCode(String(preview?.offer?.claim_code ?? preview?.offer?.code ?? selectedOffer.claim_code ?? selectedOffer.code ?? '').trim());
          setDiscountLabel(String(preview?.offer?.title ?? selectedOffer.title).trim() || null);
          return;
        }

        if (selectedCoupon?.id) {
          const preview = await userService.applyBenefitCoupon(selectedCoupon.id, {
            amount: rawAmount,
            merchant: merchantDisplay,
            note: `preview:${selectedCoupon.code}`,
            preview: true,
          });
          if (!active) return;
          const discount = Number(preview?.coupon?.discount_amount ?? preview?.coupon_discount ?? 0);
          setDiscountAmount(Number.isFinite(discount) && discount > 0 ? discount : 0);
          setDiscountCode(selectedCoupon.code);
          setDiscountLabel(selectedCoupon.title);
        }
      } catch (error: any) {
        if (!active) return;
        setDiscountAmount(0);
        setDiscountCode('');
        setDiscountLabel(null);
        setDiscountError(extractApiErrorMessage(error, 'Selected benefit is not valid for this payment.'));
      } finally {
        if (active) setIsCheckingDiscount(false);
      }
    };

    void previewDiscount();
    return () => {
      active = false;
    };
  }, [selectedCoupon, selectedOffer, rawAmount, merchantDisplay, activeCurrency]);

  const hasDiscount = Boolean(selectedOffer || selectedCoupon);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Payment" subtitle="Step 3 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Merchant</Text>
          <View style={styles.merchantRow}>
            <View style={styles.merchantIcon}>
              <Ionicons name="storefront-outline" size={18} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.merchantName}>{merchant.name}</Text>
              <Text style={styles.merchantPhone}>{merchant.phone}</Text>
            </View>
          </View>
        </Card>

        {selectedOffer ? (
          <Card>
            <Text style={styles.sectionTitle}>Offer Applied</Text>
            <View style={styles.benefitCard}>
              <View style={styles.benefitBadge}>
                <Ionicons name="gift-outline" size={14} color={colors.primary} />
                <Text style={styles.benefitBadgeText}>{selectedOffer.badge ?? 'Offer'}</Text>
              </View>
              <Text style={styles.benefitTitle}>{selectedOffer.title}</Text>
              {selectedOffer.reward ? <Text style={styles.benefitHint}>{selectedOffer.reward}</Text> : null}
              {selectedOffer.minSpend ? <Text style={styles.benefitHint}>Min spend: {selectedOffer.minSpend}</Text> : null}
            </View>
          </Card>
        ) : null}

        {!selectedOffer && selectedCoupon ? (
          <Card>
            <Text style={styles.sectionTitle}>Coupon Applied</Text>
            <View style={styles.benefitCard}>
              <View style={styles.benefitBadge}>
                <Ionicons name="pricetag-outline" size={14} color={colors.primary} />
                <Text style={styles.benefitBadgeText}>{selectedCoupon.code}</Text>
              </View>
              <Text style={styles.benefitTitle}>{selectedCoupon.title}</Text>
              {selectedCoupon.minSpend ? <Text style={styles.benefitHint}>Min spend: {selectedCoupon.minSpend}</Text> : null}
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Summary</Text>
          <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Original Amount</Text><Text style={styles.summaryValue}>{formatCurrencyAmount(rawAmount, activeCurrency)}</Text></View>
          {hasDiscount ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{selectedOffer ? 'Offer Discount' : `Coupon (${discountCode || selectedCoupon?.code})`}</Text>
              <Text style={styles.summaryValue}>
                {isCheckingDiscount ? 'Checking...' : `- ${formatCurrencyAmount(discountAmount, activeCurrency)}`}
              </Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Fee</Text><Text style={styles.summaryValue}>{formatCurrencyAmount(fee, activeCurrency)}</Text></View>
          <View style={styles.summaryRow}><Text style={styles.summaryLabel}>Wallet Debit</Text><Text style={styles.summaryValue}>{formatCurrencyAmount(total, activeCurrency)}</Text></View>
          {reference ? (
            <View style={styles.noteRow}><Ionicons name="document-text-outline" size={16} color={colors.body} /><Text style={styles.noteText}>{reference}</Text></View>
          ) : null}
          {note ? (
            <View style={styles.noteRow}><Ionicons name="chatbox-ellipses-outline" size={16} color={colors.body} /><Text style={styles.noteText}>{note}</Text></View>
          ) : null}
          {discountLabel ? <Text style={styles.benefitText}>{discountLabel}</Text> : null}
          {discountError ? <Text style={styles.warningText}>{discountError}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter PIN</Text>
          <TextInput
            style={styles.pinInput}
            placeholder="Enter your PIN"
            placeholderTextColor={colors.muted}
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Processing...' : 'Confirm Payment'}
          disabled={isSubmitting}
          onPress={async () => {
            if (!merchantIdentifier) {
              setSubmitError('Merchant is required.');
              return;
            }
            if (!amount || Number(amount) <= 0) {
              setSubmitError('Enter a valid amount.');
              return;
            }
            if (hasDiscount && isCheckingDiscount) {
              setSubmitError('Checking benefit eligibility. Please wait.');
              return;
            }
            if ((selectedOffer || selectedCoupon) && discountAmount <= 0) {
              setSubmitError(discountError ?? 'Selected benefit is not valid for this payment.');
              return;
            }
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            try {
              setSubmitError(null);
              setIsSubmitting(true);
              const response = await userService.createWalletPayment(
                {
                  merchant: merchantDisplay,
                  amount: rawAmount,
                  pin: pin.trim(),
                  reference: reference || undefined,
                  note: note || undefined,
                  currency: activeCurrency,
                  offer_id: selectedOffer?.id || undefined,
                  coupon_id: !selectedOffer && selectedCoupon ? selectedCoupon.id : undefined,
                  coupon_code: !selectedOffer && selectedCoupon ? selectedCoupon.code : undefined,
                },
                paymentIdempotencyKeyRef.current,
              );

              const payment = response?.wallet?.payment ?? response?.payment ?? {};
              const transaction = response?.wallet?.transaction ?? response?.transaction ?? {};
              const newBalance = response?.wallet?.new_balance ?? response?.new_balance;
              if (typeof newBalance === 'number' && session?.user) {
                await updateSession({ user: { ...session.user, balance: newBalance } });
              }

              navigation.replace('PaymentSuccessScreen', {
                amount: payment.amount ?? rawAmount,
                payable: payment.net_amount ?? payableAmount,
                charge: payment.fee ?? fee,
                total_amount: rawAmount,
                final_amount: payment.net_amount ?? payableAmount,
                trx: transaction.reference ?? payment.payment_id,
                status: payment.status ?? 'COMPLETED',
                created_at: payment.created_at ?? transaction.created_at ?? new Date().toISOString(),
                note: payment.note ?? note ?? undefined,
                reference: payment.reference ?? reference ?? undefined,
                recipient: merchant.name,
                merchant: merchant.name,
                new_balance: newBalance,
                method: 'Merchant Payment',
                transactionType: 'Payment',
                coupon_code: payment?.coupon?.coupon_code,
                coupon_discount: payment?.coupon?.coupon_discount,
                offer_title: payment?.offer?.offer_title,
                offer_code: payment?.offer?.offer_code,
                offer_discount: payment?.offer?.offer_discount,
                original_amount: rawAmount,
              });
            } catch (error: any) {
              setSubmitError(extractApiErrorMessage(error, 'Payment failed. Please try again.'));
            } finally {
              setIsSubmitting(false);
            }
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    merchantRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    merchantIcon: {
      width: 36, height: 36, borderRadius: 18, backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center', justifyContent: 'center',
    },
    merchantName: { fontFamily: fonts.bold, color: colors.text },
    merchantPhone: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    benefitCard: {
      gap: spacing.xs,
    },
    benefitBadge: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
    },
    benefitBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    benefitTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    benefitHint: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.s,
      borderBottomWidth: 1, borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: { fontFamily: fonts.regular, color: colors.body },
    summaryValue: { fontFamily: fonts.bold, color: colors.text },
    noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    benefitText: { marginTop: spacing.s, fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    warningText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.warning },
    pinInput: {
      borderWidth: 1, borderColor: colors.borderLight, borderRadius: 14, paddingHorizontal: spacing.m,
      paddingVertical: spacing.m, fontFamily: fonts.bold, fontSize: 16, color: colors.text,
      backgroundColor: colors.surfaceAlt,
    },
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
  });
