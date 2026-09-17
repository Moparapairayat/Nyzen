import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getCurrencySymbol } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Method = {
  id?: string;
  name: string;
  subtitle: string;
  icon: string;
  speed: string;
  provider: string;
  methodCode: string;
  currency: string;
  entryCurrency?: string;
  walletCreditCurrency?: string;
  payableCurrency?: string;
  minAmount: number;
  maxAmount: number;
  feePercent: number;
  feeFixed: number;
};

const fallbackMethod: Method = {
  name: 'Card Payment',
  subtitle: 'USD - Instant',
  icon: 'card-outline',
  speed: 'Instant',
  provider: 'NyZen',
  methodCode: 'CARD_GATEWAY',
  currency: 'USD',
  entryCurrency: 'USD',
  walletCreditCurrency: 'USD',
  payableCurrency: 'USD',
  minAmount: 5,
  maxAmount: 2500,
  feePercent: 0,
  feeFixed: 0,
};

const presets = [20, 50, 100, 200, 500, 1000];

const toNumber = (value: unknown): number => {
  const parsed = Number(String(value ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

export function AddMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const method: Method = route.params?.method ?? fallbackMethod;
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const currency = String(method.currency || 'USD').toUpperCase();
  const inputCurrency = String(method.entryCurrency || method.payableCurrency || currency).toUpperCase();
  const creditCurrency = String(method.walletCreditCurrency || currency).toUpperCase();
  const payableCurrency = String(method.payableCurrency || inputCurrency).toUpperCase();
  const currencySymbol = getCurrencySymbol(inputCurrency as any);
  const isBkash = method.methodCode === 'BKASH_PGW';

  const { data: walletSummaryData } = useQuery({
    queryKey: ['wallet-summary'],
    queryFn: () => userService.getWalletSummary(),
  });

  const walletBalance = Number(walletSummaryData?.wallet?.available_balance ?? 0);
  const numericAmount = toNumber(amount);
  const inputToCreditRate = useMemo(() => {
    if (inputCurrency === creditCurrency) {
      return 1;
    }

    const supportedCurrencies = Array.isArray(walletSummaryData?.supported_currencies)
      ? walletSummaryData.supported_currencies
      : [];
    const match = supportedCurrencies.find(
      (item: any) => String(item?.code ?? '').trim().toUpperCase() === inputCurrency,
    );
    const rate = Number(match?.rate_to_display ?? 0);
    return Number.isFinite(rate) && rate > 0 ? rate : 1;
  }, [creditCurrency, inputCurrency, walletSummaryData?.supported_currencies]);
  const creditAmount = useMemo(() => {
    if (numericAmount <= 0) return 0;
    if (!isBkash) return numericAmount;
    return Number((numericAmount * inputToCreditRate).toFixed(2));
  }, [inputToCreditRate, isBkash, numericAmount]);
  const charge = useMemo(() => {
    if (numericAmount <= 0) return 0;
    const fee = numericAmount * (Number(method.feePercent ?? 0) / 100) + Number(method.feeFixed ?? 0);
    return Number(fee.toFixed(2));
  }, [method.feeFixed, method.feePercent, numericAmount]);
  const payable = useMemo(
    () => Number(((isBkash ? numericAmount : numericAmount) + charge).toFixed(2)),
    [charge, isBkash, numericAmount],
  );
  const suggestionAmounts = useMemo(
    () => presets.filter((value) => value >= method.minAmount && value <= method.maxAmount),
    [method.maxAmount, method.minAmount],
  );

  const amountError = useMemo(() => {
    if (!amount.trim()) return 'Enter an amount to continue.';
    if (numericAmount <= 0) return 'Enter a valid amount.';
    if (numericAmount < method.minAmount) {
      return `Minimum amount is ${formatCurrencyAmount(method.minAmount, inputCurrency as any)}.`;
    }
    if (numericAmount > method.maxAmount) {
      return `Maximum amount is ${formatCurrencyAmount(method.maxAmount, inputCurrency as any)}.`;
    }
    return '';
  }, [amount, inputCurrency, method.maxAmount, method.minAmount, numericAmount]);
  const displayError = error || (amount.trim() ? amountError : '');

  const handleContinue = () => {
    const nextError = amountError;
    setError(nextError);
    if (nextError) return;

    navigation.navigate('AddMoneyReviewScreen', {
      method,
      amount: creditAmount,
      inputAmount: numericAmount,
      inputCurrency,
      creditCurrency,
      payableCurrency,
      charge,
      payable,
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Add Money"
        subtitle="Step 2 of 3"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('AddMoneyHistoryScreen')}>
            <Ionicons name="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <View style={styles.methodSummary}>
            <View style={styles.methodLeft}>
              <View style={styles.methodIconActive}>
                <Ionicons name={method.icon as any} size={18} color={colors.primary} />
              </View>
              <View style={styles.methodTextWrap}>
                <Text style={styles.methodTitle}>{method.name}</Text>
                <Text style={styles.methodSubtitle}>{method.subtitle}</Text>
              </View>
            </View>
            <Pressable onPress={() => navigation.navigate('AddMoneyScreen')}>
              <Text style={styles.link}>Change</Text>
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Enter Amount</Text>
          <View style={styles.amountInputWrap}>
            <Text style={styles.currencySymbol}>{currencySymbol}</Text>
            <TextInput
              style={styles.amountInput}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={(value) => {
                setAmount(value);
                if (error) setError('');
              }}
            />
          </View>
          <Text style={styles.limitText}>
            Limit: {formatCurrencyAmount(method.minAmount, inputCurrency as any)} -{' '}
            {formatCurrencyAmount(method.maxAmount, inputCurrency as any)}
          </Text>
          <Text style={styles.balanceText}>
            Wallet Balance: {formatCurrencyAmount(walletBalance, creditCurrency as any)}
          </Text>
          <Text style={styles.balanceText}>
            {isBkash
              ? `Payable in ${payableCurrency}. Wallet credit will be converted to ${creditCurrency}.`
              : `Settlement: ${method.speed}`}
          </Text>
          {!!suggestionAmounts.length ? (
            <View style={styles.chipRow}>
              {suggestionAmounts.map((value) => (
                <Chip
                  key={`${method.methodCode}:${value}`}
                  label={formatCurrencyAmount(value, inputCurrency as any)}
                  selected={numericAmount === value}
                  onPress={() => {
                    setAmount(String(value));
                    if (error) setError('');
                  }}
                />
              ))}
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payment Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet Credit</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(creditAmount, creditCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Processing Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(charge, payableCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total Payable</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(payable, payableCurrency as any)}</Text>
          </View>
        </Card>

        {displayError ? <Text style={styles.error}>{displayError}</Text> : null}
        <Button label="Continue" onPress={handleContinue} />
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
    methodSummary: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    methodLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
    },
    methodTextWrap: {
      flexShrink: 1,
    },
    methodIconActive: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.primary,
    },
    methodTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    methodSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    amountInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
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
    limitText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      marginBottom: spacing.s,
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
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    link: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
