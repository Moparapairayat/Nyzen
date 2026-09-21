import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  ActionButton,
  AmountKeypad,
  ChoiceChip,
  PageHeader,
  ProviderMark,
  applyAmountKey,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { maskAccount } from './billPayCatalog';

const QUICK_AMOUNTS = [500, 1000, 2000, 5000];

/** Pay bills, step 3: how much, on the same keypad as every other amount in the app. */
export function BillPayAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = route.params ?? {};
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [amountText, setAmountText] = useState(() => (params.amount ? String(params.amount) : ''));

  const billerName = String(params.billerName ?? 'Biller');
  const min = Number(params.minAmount ?? 0) || 0;
  const max = Number(params.maxAmount ?? 0) || 0;
  const fee = Number(params.feeBdt ?? 0) || 0;
  const amount = Number(amountText) || 0;
  const problem =
    amount <= 0
      ? null
      : min > 0 && amount < min
        ? `The smallest ${billerName} payment is ${formatCurrencyAmount(min, 'BDT')}.`
        : max > 0 && amount > max
          ? `The largest ${billerName} payment is ${formatCurrencyAmount(max, 'BDT')}.`
          : null;
  const hint = [
    min && max ? `${formatCurrencyAmount(min, 'BDT')} to ${formatCurrencyAmount(max, 'BDT')}` : null,
    fee ? `Fee ${formatCurrencyAmount(fee, 'BDT')}` : 'No fee',
  ]
    .filter(Boolean)
    .join(' · ');
  const quickAmounts = QUICK_AMOUNTS.filter((value) => (!min || value >= min) && (!max || value <= max));
  const ready = amount > 0 && !problem;

  const handleContinue = () => {
    if (!ready) return;
    navigation.navigate('BillPayReviewScreen', {
      categoryId: params.categoryId,
      categoryName: params.categoryName,
      billerId: params.billerId,
      billerName: params.billerName,
      billerLogo: params.billerLogo,
      accountLabel: params.accountLabel,
      accountNumber: params.accountNumber,
      customerName: params.customerName,
      billingMonth: params.billingMonth,
      amount,
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <View style={styles.body}>
        <View style={styles.to}>
          <ProviderMark name={billerName} imageUrl={params.billerLogo} size={28} />
          <Text style={styles.toText} numberOfLines={1}>
            {billerName}
            {params.accountNumber ? ` · ${maskAccount(String(params.accountNumber))}` : ''}
          </Text>
        </View>

        <View
          style={styles.amountRow}
          accessibilityLabel={`Amount ${amount ? formatCurrencyAmount(amount, 'BDT') : 'empty'}`}
        >
          <Text style={[styles.currency, !amountText && styles.placeholder]}>৳</Text>
          <Text style={[styles.amount, !amountText && styles.placeholder]} numberOfLines={1} adjustsFontSizeToFit>
            {amountText || '0'}
          </Text>
        </View>
        <Text style={[styles.hint, problem ? { color: colors.danger } : null]}>{problem ?? hint}</Text>

        {quickAmounts.length ? (
          <View style={styles.chips}>
            {quickAmounts.map((value) => (
              <ChoiceChip
                key={String(value)}
                label={formatCurrencyAmount(value, 'BDT')}
                selected={amount === value}
                onPress={() => setAmountText(String(value))}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />
        <View style={styles.keypad}>
          <AmountKeypad onKey={(key) => setAmountText((previous) => applyAmountKey(previous, key))} />
        </View>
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
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.m,
    },
    to: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 6,
      paddingRight: spacing.m - 2,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      maxWidth: '100%',
    },
    currency: {
      fontSize: 34,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amount: {
      flexShrink: 1,
      fontSize: 54,
      lineHeight: 64,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -1,
    },
    placeholder: {
      color: colors.muted,
    },
    hint: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    chips: {
      marginTop: spacing.l,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.s,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    keypad: {
      marginTop: spacing.m,
    },
  });
