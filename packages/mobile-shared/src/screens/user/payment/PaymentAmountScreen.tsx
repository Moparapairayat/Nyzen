import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { ActionButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { userService } from '../../../services/ui/user';
import {
  type CurrencyCode,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../services/currencyStore';
import { CURRENCY_NAMES, SUPPORTED_CURRENCIES, flagForCurrency } from '../accounts/accountKit';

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

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

// Quick picks sized to the currency.
const QUICK: Record<string, number[]> = {
  BDT: [100, 500, 1000, 2000],
};
const DEFAULT_QUICK = [10, 25, 50, 100];

/** How much to pay a merchant: a big amount with its own keypad, balance check and coupon progress. */
export function PaymentAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);

  const merchant: Merchant = route.params?.merchant ?? { name: 'Merchant', phone: '' };
  const merchantIdentifier: string = route.params?.merchantIdentifier ?? merchant.phone;
  const handle = merchant.username ? `@${merchant.username}` : merchant.phone;
  const coupon: SelectedCoupon | null = route.params?.coupon
    ? {
        id: String(route.params.coupon.id ?? ''),
        code: String(route.params.coupon.code ?? ''),
        title: String(route.params.coupon.title ?? ''),
        minSpend: route.params.coupon.minSpend ? String(route.params.coupon.minSpend) : undefined,
      }
    : null;

  const [currency, setCurrency] = useState<CurrencyCode>(
    SUPPORTED_CURRENCIES.includes(route.params?.currency) ? route.params.currency : activeCurrency,
  );
  const [amountInput, setAmountInput] = useState(String(route.params?.amount ?? '').trim());
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', String(session?.user?.id ?? 'guest'), activeCurrency],
    queryFn: () => userService.getWalletSummary(),
  });
  const balances = useMemo(() => {
    const rows: any[] = Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : [];
    const map: Record<string, number> = {};
    rows.forEach((row) => {
      map[String(row?.currency ?? '').toUpperCase()] = Number(row?.available_balance ?? row?.balance ?? 0) || 0;
    });
    return map;
  }, [summaryQuery.data?.wallets]);
  const balance = balances[currency] ?? 0;
  const balanceKnown = summaryQuery.isSuccess;

  const amount = Number(amountInput) || 0;
  const overBalance = balanceKnown && amount > balance;
  const minSpend = coupon?.minSpend ? Number(coupon.minSpend.replace(/[^0-9.]/g, '')) || 0 : 0;
  const shortForCoupon = coupon && minSpend > 0 && amount < minSpend ? minSpend - amount : 0;
  const canContinue = amount > 0 && !overBalance;
  const quick = QUICK[currency] ?? DEFAULT_QUICK;

  const pressKey = (key: (typeof KEYS)[number]) => {
    haptics.tap();
    setAmountInput((value) => {
      if (key === 'back') return value.slice(0, -1);
      if (key === '.') return value.includes('.') ? value : `${value || '0'}.`;
      const [whole, fraction] = value.split('.');
      if (fraction !== undefined && fraction.length >= 2) return value;
      if (fraction === undefined && whole.length >= 9) return value;
      if (value === '0') return key;
      return value + key;
    });
  };

  const shownAmount = amountInput
    ? amountInput.includes('.')
      ? `${formatCurrencyAmount(Number(amountInput.split('.')[0]) || 0, currency).replace(/\.\d+$/, '')}.${amountInput.split('.')[1]}`
      : formatCurrencyAmount(amount, currency).replace(/\.00$/, '')
    : formatCurrencyAmount(0, currency).replace(/\.00$/, '');

  const onContinue = () => {
    if (!canContinue) return;
    haptics.select();
    navigation.navigate('PaymentReviewScreen', {
      merchant,
      merchantIdentifier,
      amount: String(amount),
      currency,
      reference: reference.trim(),
      note: note.trim(),
      coupon,
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <PageHeader title="Pay" onBack={() => navigation.goBack()} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.payee}>
          <UserAvatar name={merchant.name} size={42} />
          <View style={styles.flex}>
            <Text style={styles.payeeLabel}>Paying</Text>
            <Text style={styles.payeeName} numberOfLines={1}>
              {merchant.name}
              {handle ? <Text style={styles.payeeHandle}> · {handle}</Text> : null}
            </Text>
          </View>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button">
            <Text style={styles.change}>Change</Text>
          </Pressable>
        </View>

        <View style={styles.amountBlock}>
          <Text
            style={[styles.amount, !amountInput && styles.amountEmpty, overBalance && styles.amountBad]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {shownAmount}
          </Text>
          <Pressable
            style={styles.currency}
            onPress={() => {
              haptics.select();
              setPickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Pay from ${currency} balance`}
          >
            <Text style={styles.currencyFlag}>{flagForCurrency(currency)}</Text>
            <Text style={styles.currencyText}>{currency}</Text>
            <AppIcon name="chevronDown" size={12} color={colors.text} weight="bold" />
          </Pressable>
          {overBalance ? (
            <View style={styles.balanceRow}>
              <AppIcon name="warning" size={14} color={colors.danger} weight="fill" />
              <Text style={[styles.balanceText, styles.balanceBad]}>Not enough balance</Text>
              <Pressable onPress={() => navigation.navigate('AddMoneyScreen')} hitSlop={8} accessibilityRole="button">
                <Text style={styles.addMoney}>Add money</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.balanceText}>
              {balanceKnown ? `Balance ${formatCurrencyAmount(balance, currency)}` : ' '}
            </Text>
          )}
        </View>

        <View style={styles.quick}>
          {quick.map((value) => {
            const on = amount === value;
            return (
              <Pressable
                key={value}
                style={[styles.quickChip, on && styles.quickChipOn]}
                onPress={() => {
                  haptics.select();
                  setAmountInput(String(value));
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.quickText, on && styles.quickTextOn]}>
                  {formatCurrencyAmount(value, currency).replace(/\.00$/, '')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {coupon ? (
          <View style={[styles.coupon, shortForCoupon ? styles.couponWait : styles.couponOk]}>
            <AppIcon
              name={shortForCoupon ? 'tag' : 'checkCircle'}
              size={16}
              color={shortForCoupon ? (isDark ? colors.accent : '#8A5A00') : colors.success}
              weight="fill"
            />
            <Text style={styles.couponText} numberOfLines={2}>
              {shortForCoupon
                ? `Add ${formatCurrencyAmount(shortForCoupon, currency)} more to use ${coupon.code}`
                : `${coupon.code} applied${coupon.title ? ` · ${coupon.title}` : ''}`}
            </Text>
          </View>
        ) : null}

        {extrasOpen ? (
          <View style={styles.extras}>
            <TextInput
              style={styles.input}
              value={reference}
              onChangeText={setReference}
              placeholder="Invoice or reference"
              placeholderTextColor={colors.muted}
              maxLength={40}
              accessibilityLabel="Invoice or reference"
            />
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder="Note (optional)"
              placeholderTextColor={colors.muted}
              maxLength={80}
              accessibilityLabel="Note"
            />
          </View>
        ) : (
          <Pressable style={styles.extrasLink} onPress={() => setExtrasOpen(true)} accessibilityRole="button">
            <AppIcon name="edit" size={14} color={colors.primary} />
            <Text style={styles.extrasText}>Add reference or note</Text>
          </Pressable>
        )}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing.s }]}>
        <View style={styles.keypad}>
          {KEYS.map((key) => (
            <Pressable
              key={key}
              style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              onPress={() => pressKey(key)}
              onLongPress={key === 'back' ? () => setAmountInput('') : undefined}
              accessibilityRole="button"
              accessibilityLabel={key === 'back' ? 'Delete' : key}
            >
              {key === 'back' ? (
                <AppIcon name="backspace" size={24} color={colors.text} />
              ) : (
                <Text style={styles.keyText}>{key === '.' ? '·' : key}</Text>
              )}
            </Pressable>
          ))}
        </View>
        <ActionButton
          label={
            amount <= 0
              ? 'Enter an amount'
              : overBalance
                ? 'Not enough balance'
                : `Continue · ${formatCurrencyAmount(amount, currency)}`
          }
          disabled={!canContinue}
          onPress={onContinue}
        />
      </View>

      <Modal
        visible={pickerOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)} accessibilityLabel="Close" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Pay from</Text>
            {SUPPORTED_CURRENCIES.map((code) => {
              const selected = code === currency;
              return (
                <Pressable
                  key={code}
                  style={[styles.sheetRow, selected && styles.sheetRowOn]}
                  onPress={() => {
                    haptics.select();
                    setCurrency(code);
                    setPickerOpen(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.sheetFlag}>{flagForCurrency(code)}</Text>
                  <View style={styles.flex}>
                    <Text style={styles.sheetName}>{CURRENCY_NAMES[code] ?? code}</Text>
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
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    payee: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    payeeLabel: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    payeeName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    payeeHandle: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    change: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    amountBlock: {
      alignItems: 'center',
      paddingTop: spacing.l,
    },
    amount: {
      fontSize: 52,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -1,
    },
    amountEmpty: {
      color: colors.muted,
    },
    amountBad: {
      color: colors.danger,
    },
    currency: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    currencyFlag: {
      fontSize: 15,
    },
    currencyText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    balanceRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    balanceText: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceBad: {
      marginTop: 0,
      color: colors.danger,
      fontFamily: fonts.bold,
    },
    addMoney: {
      marginLeft: 4,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    quick: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.s,
    },
    quickChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    quickChipOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    quickText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    quickTextOn: {
      color: colors.primary,
    },
    coupon: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.l,
    },
    couponWait: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FFF6E0',
    },
    couponOk: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    couponText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    extras: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    input: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    extrasLink: {
      marginTop: spacing.m,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.xs,
    },
    extrasText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    bottom: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.xs,
      backgroundColor: colors.background,
    },
    keypad: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.s,
    },
    key: {
      width: '33.333%',
      height: 54,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.l,
    },
    keyPressed: {
      backgroundColor: colors.surfaceAlt,
    },
    keyText: {
      fontSize: 26,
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
      marginBottom: spacing.s,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.s + 4,
      borderRadius: radius.l,
    },
    sheetRowOn: {
      backgroundColor: colors.primarySoft,
    },
    sheetFlag: {
      fontSize: 26,
    },
    sheetName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBalance: {
      marginTop: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
