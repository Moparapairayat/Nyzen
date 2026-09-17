import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency, getCurrencySymbol } from '../../../services/currencyStore';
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

const amountOptions = ['10', '25', '50', '100', '150', '250'];

export function PaymentAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const merchant: Merchant = route.params?.merchant ?? { name: 'Merchant', phone: '' };
  const merchantIdentifier: string = route.params?.merchantIdentifier ?? merchant.phone;
  const selectedCoupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend
          ? String(route.params.coupon.minSpend)
          : undefined,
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
  const { session } = useAuth();
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const activeCurrency = getActiveCurrency();
  const currencySymbol = getCurrencySymbol(activeCurrency);
  const availableBalance = Number(session?.user?.balance ?? 0);

  const fee = useMemo(() => 0, []);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Payment" subtitle="Step 2 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Merchant</Text>
          <Text style={styles.merchantName}>{merchant.name}</Text>
          <Text style={styles.merchantPhone}>{merchant.phone}</Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter Amount</Text>
          <View style={styles.amountInputWrap}>
            <Text style={styles.currencySymbol}>{currencySymbol}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <Text style={styles.balanceText}>
            Available Balance: {formatCurrencyAmount(availableBalance, activeCurrency)}
          </Text>
          <View style={styles.chipRow}>
            {amountOptions.map((value) => (
              <Chip
                key={value}
                label={formatCurrencyAmount(value, activeCurrency)}
                selected={amount === value}
                onPress={() => setAmount(value)}
              />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Reference</Text>
          <Input label="Invoice / Reference" placeholder="Enter reference" value={reference} onChangeText={setReference} />
          <Input label="Note (optional)" placeholder="Add a note" value={note} onChangeText={setNote} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(fee.toFixed(2), activeCurrency)}</Text>
          </View>
        </Card>

        {selectedOffer ? (
          <Card>
            <Text style={styles.sectionTitle}>Selected Offer</Text>
            <View style={styles.couponBadge}>
              <Text style={styles.couponCode}>{selectedOffer.badge ?? 'Offer'}</Text>
            </View>
            <Text style={styles.couponTitle}>{selectedOffer.title}</Text>
            {selectedOffer.reward ? <Text style={styles.couponHint}>{selectedOffer.reward}</Text> : null}
            {selectedOffer.minSpend ? (
              <Text style={styles.couponHint}>Min spend: {selectedOffer.minSpend}</Text>
            ) : null}
          </Card>
        ) : null}

        {selectedCoupon ? (
          <Card>
            <Text style={styles.sectionTitle}>Selected Coupon</Text>
            <View style={styles.couponBadge}>
              <Text style={styles.couponCode}>{selectedCoupon.code}</Text>
            </View>
            <Text style={styles.couponTitle}>{selectedCoupon.title}</Text>
            {selectedCoupon.minSpend ? (
              <Text style={styles.couponHint}>Min spend: {selectedCoupon.minSpend}</Text>
            ) : null}
          </Card>
        ) : null}

        <Button
          label="Continue"
          onPress={() =>
            navigation.navigate('PaymentReviewScreen', {
              merchant,
              merchantIdentifier,
              amount,
              reference,
              note,
              offer: selectedOffer,
              coupon: selectedCoupon,
            })
          }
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
    merchantName: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    merchantPhone: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.border,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    currencySymbol: {
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.text,
      marginRight: spacing.s,
    },
    amountInput: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 28,
      color: colors.text,
    },
    balanceText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    couponBadge: {
      alignSelf: 'flex-start',
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
    },
    couponCode: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    couponTitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    couponHint: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
  });
