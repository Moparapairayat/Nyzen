import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  CurrencyCode,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { convertApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type Quote = {
  id: string;
  status: string;
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  sell: number;
  buy: number;
  fee: number;
  rate: string;
  spreadPercent: string;
  expiresAt: number;
};

const CURRENCIES: CurrencyCode[] = ['USD', 'USDT', 'GBP', 'BDT'];

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  USDT: 'Tether USD',
  GBP: 'British Pound',
  BDT: 'Bangladeshi Taka',
};

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

/** Flag emoji for a currency: ISO 4217 codes start with the country (EUR → EU). */
function flagForCurrency(currency: string): string {
  const code = currency.slice(0, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

function toQuote(raw: any): Quote | null {
  if (!raw || typeof raw !== 'object') return null;
  const amountOf = (money: any) => Number(money?.amount ?? 0) || 0;
  return {
    id: String(raw.id ?? ''),
    status: String(raw.status ?? 'open'),
    fromCurrency: String(raw.from_currency ?? 'USD').toUpperCase() as CurrencyCode,
    toCurrency: String(raw.to_currency ?? 'USDT').toUpperCase() as CurrencyCode,
    sell: amountOf(raw.sell),
    buy: amountOf(raw.buy),
    fee: amountOf(raw.fee),
    rate: String(raw.rate ?? ''),
    spreadPercent: String(raw.spread_percent ?? ''),
    expiresAt: Date.now() + Math.max(0, Number(raw.expires_in ?? 30)) * 1000,
  };
}

/** "121.6" rather than "121.60000000" — rates keep only meaningful digits. */
function formatRate(rate: string): string {
  const value = Number(rate);
  if (!Number.isFinite(value) || value <= 0) return '—';
  const fixed = value >= 100 ? value.toFixed(2) : value.toFixed(4);
  return fixed.replace(/0+$/, '').replace(/\.$/, '');
}

export function ConvertScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);

  const initialFrom = (CURRENCIES.includes(route.params?.from) ? route.params.from : activeCurrency) as CurrencyCode;
  const [fromCurrency, setFromCurrency] = useState<CurrencyCode>(initialFrom);
  const [toCurrency, setToCurrency] = useState<CurrencyCode>(
    CURRENCIES.find((code) => code !== initialFrom && code === (route.params?.to ?? 'USDT')) ??
      CURRENCIES.find((code) => code !== initialFrom) ??
      'USDT',
  );
  const [amount, setAmount] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [converted, setConverted] = useState<Quote | null>(null);
  const [picker, setPicker] = useState<'from' | 'to' | null>(null);
  const [now, setNow] = useState(Date.now());
  // Bumped to fetch a fresh quote for the same amount (expiry, failed convert).
  const [requote, setRequote] = useState(0);
  const quoteRequest = useRef(0);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletSummary(),
  });
  const balances = useMemo(() => {
    const rows: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
    const map: Record<string, number> = {};
    rows.forEach((row) => {
      map[String(row?.currency ?? '').toUpperCase()] = Number(row?.available_balance ?? row?.balance ?? 0) || 0;
    });
    return map;
  }, [summaryQuery.data?.wallets]);
  const fromBalance = balances[fromCurrency] ?? 0;
  const amountValue = Number(amount) || 0;
  const minAmount = fromCurrency === 'BDT' ? 10 : 0.05;
  const underMin = amountValue > 0 && amountValue < minAmount;
  const overBalance = amountValue > fromBalance;

  // Ask for a fresh quote shortly after the user stops typing.
  useEffect(() => {
    setError(null);
    if (amountValue < minAmount || fromCurrency === toCurrency) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    const request = ++quoteRequest.current;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const response = await convertApi.createConvertQuote({
          from_currency: fromCurrency,
          to_currency: toCurrency,
          amount: amountValue.toFixed(2),
        });
        if (request === quoteRequest.current) setQuote(toQuote(response?.quote));
      } catch (quoteError) {
        if (request === quoteRequest.current) {
          setError(extractApiErrorMessage(quoteError, 'Could not get a rate. Try again.'));
          setQuote(null);
        }
      } finally {
        if (request === quoteRequest.current) setQuoting(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [amountValue, fromCurrency, toCurrency, requote, minAmount]);

  // Tick the countdown, and requote when the held rate runs out.
  useEffect(() => {
    if (!quote || converted) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote, converted]);
  const secondsLeft = quote ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : 0;
  useEffect(() => {
    if (quote && secondsLeft === 0 && isFocused && !converting && !converted) {
      setRequote((value) => value + 1);
    }
  }, [secondsLeft, quote, isFocused, converting, converted]);

  const pressKey = (key: (typeof KEYS)[number]) => {
    setAmount((value) => {
      if (key === 'back') return value.slice(0, -1);
      if (key === '.') return value.includes('.') ? value : `${value || '0'}.`;
      const [whole, fraction] = value.split('.');
      if (fraction !== undefined && fraction.length >= 2) return value;
      if (fraction === undefined && whole.length >= 9) return value;
      if (value === '0') return key;
      return value + key;
    });
  };

  const swap = () => {
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
  };

  const chooseCurrency = (code: CurrencyCode) => {
    if (picker === 'from') {
      if (code === toCurrency) setToCurrency(fromCurrency);
      setFromCurrency(code);
    } else if (picker === 'to') {
      if (code === fromCurrency) setFromCurrency(toCurrency);
      setToCurrency(code);
    }
    setPicker(null);
  };

  const convert = async () => {
    if (!quote || converting) return;
    setConverting(true);
    setError(null);
    try {
      // The quote id doubles as the idempotency key: a retry cannot convert twice.
      const response = await convertApi.convertCurrency({ quote_id: quote.id }, `convert-${quote.id}`);
      setConverted(toQuote(response?.conversion) ?? quote);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['home-recent-transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (convertError) {
      setError(extractApiErrorMessage(convertError, 'The conversion did not go through. Try again.'));
      setRequote((value) => value + 1);
    } finally {
      setConverting(false);
    }
  };

  const canConvert = Boolean(quote) && !quoting && !converting && !overBalance && !underMin && secondsLeft > 0;

  if (converted) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.successWrap}>
          <View style={styles.successIcon}>
            <AppIcon name="checkCircle" size={56} color={colors.success} weight="fill" />
          </View>
          <Text style={styles.successTitle}>Converted</Text>
          <Text style={styles.successAmount}>
            {formatCurrencyAmount(converted.buy, converted.toCurrency)}
          </Text>
          <Text style={styles.successText}>
            {formatCurrencyAmount(converted.sell, converted.fromCurrency)} from your {converted.fromCurrency} balance is now in
            your {converted.toCurrency} balance.
          </Text>
          <View style={styles.successRow}>
            <Text style={styles.successLabel}>Rate</Text>
            <Text style={styles.successValue}>
              1 {converted.fromCurrency} = {formatRate(converted.rate)} {converted.toCurrency}
            </Text>
          </View>
          <View style={styles.successRow}>
            <Text style={styles.successLabel}>Fee</Text>
            <Text style={styles.successValue}>{formatCurrencyAmount(converted.fee, converted.toCurrency)}</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('DashboardScreen'))}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Convert" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Currency details</Text>

          <View style={[styles.box, overBalance && styles.boxError]}>
            <View style={styles.boxTop}>
              <Text style={styles.boxLabel}>From</Text>
              <Pressable
                onPress={() => setAmount(fromBalance > 0 ? String(Math.floor(fromBalance * 100) / 100) : '')}
                accessibilityRole="button"
                accessibilityLabel="Use my whole balance"
                hitSlop={8}
              >
                <Text style={styles.balanceText}>
                  Balance {formatCurrencyAmount(fromBalance, fromCurrency)} · <Text style={styles.maxText}>Max</Text>
                </Text>
              </Pressable>
            </View>
            <View style={styles.boxRow}>
              <Text style={[styles.amountText, !amount && styles.amountPlaceholder]} numberOfLines={1} adjustsFontSizeToFit>
                {amount || '0'}
              </Text>
              <Pressable
                style={styles.currencyPill}
                onPress={() => setPicker('from')}
                accessibilityRole="button"
                accessibilityLabel={`From ${CURRENCY_NAMES[fromCurrency]}. Change`}
              >
                <Text style={styles.flag}>{flagForCurrency(fromCurrency)}</Text>
                <Text style={styles.pillText}>{fromCurrency}</Text>
                <AppIcon name="chevronDown" size={14} color={colors.text} weight="bold" />
              </Pressable>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.swapButton, pressed && styles.pressed]}
            onPress={swap}
            accessibilityRole="button"
            accessibilityLabel="Swap currencies"
          >
            <AppIcon name="transfer" size={18} color={colors.white} weight="bold" style={styles.swapIcon} />
          </Pressable>

          <View style={styles.box}>
            <View style={styles.boxTop}>
              <Text style={styles.boxLabel}>You get</Text>
              <Text style={styles.balanceText}>
                Balance {formatCurrencyAmount(balances[toCurrency] ?? 0, toCurrency)}
              </Text>
            </View>
            <View style={styles.boxRow}>
              {quoting ? (
                <ActivityIndicator color={colors.primary} style={styles.quoteLoader} />
              ) : (
                <Text style={[styles.amountText, !quote && styles.amountPlaceholder]} numberOfLines={1} adjustsFontSizeToFit>
                  {quote ? quote.buy.toFixed(2) : '0'}
                </Text>
              )}
              <Pressable
                style={styles.currencyPill}
                onPress={() => setPicker('to')}
                accessibilityRole="button"
                accessibilityLabel={`To ${CURRENCY_NAMES[toCurrency]}. Change`}
              >
                <Text style={styles.flag}>{flagForCurrency(toCurrency)}</Text>
                <Text style={styles.pillText}>{toCurrency}</Text>
                <AppIcon name="chevronDown" size={14} color={colors.text} weight="bold" />
              </Pressable>
            </View>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Fee{quote ? ` (${Number(quote.spreadPercent)}%)` : ''}</Text>
            <Text style={styles.detailValue}>{quote ? formatCurrencyAmount(quote.fee, quote.toCurrency) : '—'}</Text>
          </View>
        </View>

        <View style={styles.rateRow}>
          <View>
            <Text style={styles.detailLabel}>Rate</Text>
            <Text style={styles.rateValue}>
              {quote ? `1 ${quote.fromCurrency} = ${formatRate(quote.rate)} ${quote.toCurrency}` : 'Enter an amount'}
            </Text>
          </View>
          {quote ? (
            <View style={styles.timerPill}>
              <AppIcon name="timer" size={14} color={colors.primary} weight="bold" />
              <Text style={styles.timerText}>{secondsLeft}s</Text>
            </View>
          ) : null}
        </View>

        {overBalance ? (
          <Text style={styles.errorText}>
            That is more than your {fromCurrency} balance ({formatCurrencyAmount(fromBalance, fromCurrency)}).
          </Text>
        ) : underMin ? (
          <Text style={styles.errorText}>
            The minimum amount to convert is {formatCurrencyAmount(minAmount, fromCurrency)}.
          </Text>
        ) : error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : null}

        <View style={styles.keypad}>
          {KEYS.map((key) => (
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
                <Text style={styles.keyText}>{key}</Text>
              )}
            </Pressable>
          ))}
        </View>

        <Pressable
          style={({ pressed }) => [styles.primaryButton, !canConvert && styles.primaryButtonDisabled, pressed && canConvert && styles.pressed]}
          onPress={convert}
          disabled={!canConvert}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canConvert }}
        >
          {converting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.primaryButtonText}>
              {quote ? `Convert ${formatCurrencyAmount(quote.sell, quote.fromCurrency)}` : 'Convert'}
            </Text>
          )}
        </Pressable>
      </ScrollView>

      <Modal visible={picker !== null} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setPicker(null)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setPicker(null)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{picker === 'from' ? 'Convert from' : 'Convert to'}</Text>
            {CURRENCIES.map((code) => {
              const selected = code === (picker === 'from' ? fromCurrency : toCurrency);
              return (
                <Pressable
                  key={code}
                  style={[styles.sheetRow, selected && styles.sheetRowSelected]}
                  onPress={() => chooseCurrency(code)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.sheetFlag}>{flagForCurrency(code)}</Text>
                  <View style={styles.sheetText}>
                    <Text style={styles.sheetName}>{CURRENCY_NAMES[code]}</Text>
                    <Text style={styles.sheetBalance}>{formatCurrencyAmount(balances[code] ?? 0, code)}</Text>
                  </View>
                  {selected ? <AppIcon name="checkCircle" size={22} color={colors.primary} weight="fill" /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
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
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    panel: {
      marginTop: spacing.s,
      padding: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    panelTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s + 4,
    },
    box: {
      borderRadius: radius.l,
      padding: spacing.m - 4,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    boxError: {
      borderColor: colors.danger,
    },
    boxTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    boxLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    maxText: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    boxRow: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      minHeight: 44,
    },
    amountText: {
      flex: 1,
      fontSize: 30,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountPlaceholder: {
      color: colors.muted,
    },
    quoteLoader: {
      flex: 1,
      alignItems: 'flex-start',
    },
    currencyPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 40,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    flag: {
      fontSize: 18,
    },
    pillText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    swapButton: {
      alignSelf: 'center',
      width: 40,
      height: 40,
      borderRadius: 20,
      marginVertical: -12,
      zIndex: 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.surface,
    },
    swapIcon: {
      transform: [{ rotate: '90deg' }],
    },
    detailRow: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    detailLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    detailValue: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rateRow: {
      marginTop: spacing.m - 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    rateValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    timerText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    errorText: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
      textAlign: 'center',
    },
    // Three keys a row on any width: fixed thirds with the slack spread between them.
    keypad: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: spacing.s,
    },
    key: {
      width: '31.5%',
      height: 56,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
    },
    keyText: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    primaryButton: {
      marginTop: spacing.m,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryButtonDisabled: {
      opacity: 0.45,
    },
    primaryButtonText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    successWrap: {
      flex: 1,
      padding: spacing.l,
      justifyContent: 'center',
    },
    successIcon: {
      alignSelf: 'center',
      width: 96,
      height: 96,
      borderRadius: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E6F6EA',
      marginBottom: spacing.m,
    },
    successTitle: {
      textAlign: 'center',
      fontSize: 16,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    successAmount: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 34,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    successText: {
      marginTop: spacing.s,
      marginBottom: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    successRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s + 2,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    successLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    successValue: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s + 4,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m - 4,
      borderRadius: radius.l,
      marginBottom: spacing.xs,
    },
    sheetRowSelected: {
      backgroundColor: colors.primarySoft,
    },
    sheetFlag: {
      fontSize: 26,
    },
    sheetText: {
      flex: 1,
    },
    sheetName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBalance: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
