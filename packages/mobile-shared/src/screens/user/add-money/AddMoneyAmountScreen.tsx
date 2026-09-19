import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getCurrencySymbol } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { AddMoneyMethod, MethodMark, speedLabel } from './addMoneyMethods';

const fallbackMethod: AddMoneyMethod = {
  name: 'Debit or credit card',
  subtitle: 'Pay in USD with your card',
  icon: 'card',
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

const PRESETS = [20, 50, 100, 200, 500, 1000, 5000];
const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
] as const;
type KeyName = (typeof KEY_ROWS)[number][number];

export function AddMoneyAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const method: AddMoneyMethod = route.params?.method ?? fallbackMethod;
  const [amount, setAmount] = useState('');

  const currency = String(method.currency || 'USD').toUpperCase();
  const inputCurrency = String(method.entryCurrency || method.payableCurrency || currency).toUpperCase();
  const creditCurrency = String(method.walletCreditCurrency || currency).toUpperCase();
  const payableCurrency = String(method.payableCurrency || inputCurrency).toUpperCase();
  const symbol = getCurrencySymbol(inputCurrency as any);
  const isBkash = method.methodCode === 'BKASH_PGW';

  const { data: walletSummaryData } = useQuery({
    queryKey: ['wallet-summary', 'add-money'],
    queryFn: () => userService.getWalletSummary(),
  });

  const numericAmount = Number(amount) || 0;
  // Paying in one currency to fill another uses the wallet's display rate.
  const inputToCreditRate = useMemo(() => {
    if (inputCurrency === creditCurrency) return 1;
    const supported = Array.isArray(walletSummaryData?.supported_currencies) ? walletSummaryData.supported_currencies : [];
    const match = supported.find((item: any) => String(item?.code ?? '').trim().toUpperCase() === inputCurrency);
    const rate = Number(match?.rate_to_display ?? 0);
    return Number.isFinite(rate) && rate > 0 ? rate : 1;
  }, [creditCurrency, inputCurrency, walletSummaryData?.supported_currencies]);
  const creditAmount = numericAmount <= 0 ? 0 : isBkash ? Number((numericAmount * inputToCreditRate).toFixed(2)) : numericAmount;
  const charge =
    numericAmount <= 0
      ? 0
      : Number((numericAmount * (Number(method.feePercent ?? 0) / 100) + Number(method.feeFixed ?? 0)).toFixed(2));
  const payable = Number((numericAmount + charge).toFixed(2));
  const converts = inputCurrency !== creditCurrency;

  const wallets: any[] = Array.isArray(walletSummaryData?.wallets) ? walletSummaryData.wallets : [];
  const creditRow = wallets.find((row) => String(row?.currency ?? '').toUpperCase() === creditCurrency);
  const creditBalance = Number(creditRow?.available_balance ?? creditRow?.balance ?? NaN);

  const suggestions = PRESETS.filter((value) => value >= method.minAmount && value <= method.maxAmount).slice(0, 4);

  const amountError = (() => {
    if (!amount) return '';
    if (numericAmount <= 0) return 'Enter an amount.';
    if (numericAmount < method.minAmount) return `The minimum is ${formatCurrencyAmount(method.minAmount, inputCurrency as any)}.`;
    if (numericAmount > method.maxAmount) return `The maximum is ${formatCurrencyAmount(method.maxAmount, inputCurrency as any)}.`;
    return '';
  })();
  const canContinue = numericAmount > 0 && !amountError;

  const pressKey = (key: KeyName) => {
    setAmount((previous) => {
      if (key === 'back') return previous.slice(0, -1);
      if (key === '.') {
        if (previous.includes('.')) return previous;
        return previous ? `${previous}.` : '0.';
      }
      const [whole, fraction] = previous.split('.');
      if (fraction !== undefined && fraction.length >= 2) return previous;
      if (fraction === undefined && whole.length >= 7) return previous;
      if (previous === '0') return key;
      return previous + key;
    });
  };

  const handleContinue = () => {
    if (!canContinue) return;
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
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Add money</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => navigation.navigate('AddMoneyHistoryScreen')}
          accessibilityRole="button"
          accessibilityLabel="Top-up history"
          hitSlop={6}
        >
          <AppIcon name="history" size={20} color={colors.text} weight="regular" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.methodCard}>
          <MethodMark method={method} size={40} colors={colors} />
          <View style={styles.rowText}>
            <Text style={styles.methodTitle}>{method.name}</Text>
            <Text style={styles.methodBody} numberOfLines={1}>
              {speedLabel(method)} · to your {creditCurrency} balance
            </Text>
          </View>
          <Pressable
            style={styles.changeButton}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('AddMoneyScreen'))}
            accessibilityRole="button"
            accessibilityLabel="Change payment method"
          >
            <Text style={styles.changeText}>Change</Text>
          </Pressable>
        </View>

        <Text style={styles.enterLabel}>You pay</Text>
        <Text
          style={[styles.amountText, !amount && styles.amountPlaceholder, amountError ? styles.amountError : null]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {symbol}
          {amount || '0'}
        </Text>
        <Text style={[styles.subLine, amountError ? { color: colors.danger } : null]}>
          {amountError ||
            (converts
              ? `You get ≈ ${formatCurrencyAmount(creditAmount, creditCurrency as any)} in your ${creditCurrency} balance`
              : Number.isFinite(creditBalance)
                ? `${creditCurrency} balance: ${formatCurrencyAmount(creditBalance, creditCurrency as any)}`
                : `Added to your ${creditCurrency} balance`)}
        </Text>

        <View style={styles.metaRow}>
          <View style={[styles.metaPill, charge === 0 && styles.metaPillFree]}>
            <Text style={[styles.metaText, charge === 0 && styles.metaTextFree]}>
              {charge === 0 ? 'No fee' : `Fee ${formatCurrencyAmount(charge, payableCurrency as any)}`}
            </Text>
          </View>
          <View style={styles.metaPill}>
            <Text style={styles.metaText}>
              {formatCurrencyAmount(method.minAmount, inputCurrency as any)} – {formatCurrencyAmount(method.maxAmount, inputCurrency as any)}
            </Text>
          </View>
        </View>

        {suggestions.length ? (
          <View style={styles.presets}>
            {suggestions.map((value) => {
              const selected = numericAmount === value;
              return (
                <Pressable
                  key={value}
                  style={[styles.preset, selected && styles.presetSelected]}
                  onPress={() => setAmount(String(value))}
                  accessibilityRole="button"
                >
                  <Text style={[styles.presetText, selected && styles.presetTextSelected]}>
                    {formatCurrencyAmount(value, inputCurrency as any)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.continueButton, !canContinue && styles.continueDisabled, pressed && canContinue && styles.pressed]}
          onPress={handleContinue}
          disabled={!canContinue}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
        >
          <Text style={styles.continueText}>Continue</Text>
        </Pressable>

        <View style={styles.keypad}>
          {KEY_ROWS.map((row) => (
            <View key={row.join('')} style={styles.keyRow}>
              {row.map((key) => (
                <Pressable
                  key={key}
                  style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                  onPress={() => pressKey(key)}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'back' ? 'Delete' : key}
                >
                  {key === 'back' ? (
                    <AppIcon name="backspace" size={24} color={colors.text} weight="regular" />
                  ) : (
                    <Text style={styles.keyText}>{key === '.' ? '·' : key}</Text>
                  )}
                </Pressable>
              ))}
            </View>
          ))}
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
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    methodCard: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    methodTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    methodBody: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    changeButton: {
      paddingHorizontal: spacing.s + 4,
      height: 32,
      borderRadius: radius.m,
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    changeText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    enterLabel: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amountText: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 48,
      lineHeight: 58,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountPlaceholder: {
      color: colors.border,
    },
    amountError: {
      color: colors.danger,
    },
    subLine: {
      marginTop: 2,
      minHeight: 20,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    metaRow: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.s,
    },
    metaPill: {
      paddingHorizontal: spacing.s + 2,
      height: 26,
      borderRadius: 13,
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    metaPillFree: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    metaText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    metaTextFree: {
      color: colors.success,
    },
    presets: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    preset: {
      paddingHorizontal: spacing.m,
      height: 36,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    presetSelected: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    presetText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    presetTextSelected: {
      color: colors.primary,
    },
    continueButton: {
      marginTop: spacing.l,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    continueDisabled: {
      opacity: 0.45,
    },
    continueText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    // Fixed rows of three so the keypad never wraps.
    keypad: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    keyRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    key: {
      flex: 1,
      height: 54,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
