import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, AppIconName } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import {
  CurrencyCode,
  applyCurrency,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTabBarSpace } from '../dashboard/tabBarSpace';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

type CurrencyBalance = {
  code: CurrencyCode;
  balance: number;
  /** The same balance valued in the selected currency, for comparison. */
  valueInActive: number;
};

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  BDT: 'Bangladeshi Taka',
};

/** Flag emoji for an ISO country code ("US") — regional indicator letters. */
function flagEmoji(countryCode?: string): string {
  const code = String(countryCode ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

// ISO 4217 codes start with the issuing country's code (EUR → EU).
const flagForCurrency = (currency: string) => flagEmoji(currency.slice(0, 2));

export function AccountsTabScreen() {
  const tabBarSpace = useTabBarSpace();
  const navigation = useNavigation<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);
  const [showBalance, setShowBalance] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => userService.getWalletSummary(),
  });
  const summary = summaryQuery.data;

  // Each currency is its own balance. The selected one leads; the total is
  // every balance valued in the selected currency.
  const rows: any[] = Array.isArray(summary?.wallets) ? summary.wallets : [];
  const rowFor = (code: string) => rows.find((row) => String(row?.currency ?? '').toUpperCase() === code);
  const balances: CurrencyBalance[] = SUPPORTED_CURRENCIES.map((code) => {
    const row = rowFor(code);
    return {
      code,
      balance: Number(row?.available_balance ?? row?.balance ?? 0) || 0,
      valueInActive: Number(row?.display_balance ?? 0) || 0,
    };
  });
  const activeBalance =
    balances.find((item) => item.code === activeCurrency)?.balance ??
    (Number(summary?.wallet?.available_balance ?? 0) || 0);
  const totalBalance = Number(summary?.total_balance ?? activeBalance) || 0;
  const heldCount = balances.filter((item) => item.balance > 0).length;

  const user = session?.user;
  const username = String(user?.username ?? '')
    .trim()
    .replace(/^@+/, '');

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await summaryQuery.refetch();
    } finally {
      setIsRefreshing(false);
    }
  };

  const accountActions: Array<{
    key: string;
    label: string;
    icon: AppIconName;
    primary?: boolean;
    onPress: () => void;
  }> = [
    {
      key: 'add',
      label: 'Add money',
      icon: 'addMoney',
      primary: true,
      onPress: () => navigation.navigate('AddMoneyScreen'),
    },
    {
      key: 'convert',
      label: 'Convert',
      icon: 'transfer',
      onPress: () => navigation.navigate('ConvertScreen', { from: activeCurrency }),
    },
    { key: 'receive', label: 'Receive', icon: 'qr', onPress: () => navigation.navigate('MyQrCodeScreen') },
  ];

  const manageRows: Array<{ key: string; title: string; subtitle: string; icon: AppIconName; screen: string }> = [
    {
      key: 'history',
      title: 'Transaction history',
      subtitle: 'Every payment in and out',
      icon: 'history',
      screen: 'TransactionHistoryScreen',
    },
    {
      key: 'statement',
      title: 'Statements',
      subtitle: 'Download monthly statements',
      icon: 'statement',
      screen: 'StatementScreen',
    },
    {
      key: 'receive',
      title: 'Receive money',
      subtitle: 'Your ZenTag and QR code',
      icon: 'qr',
      screen: 'MyQrCodeScreen',
    },
    {
      key: 'banks',
      title: 'Bank accounts',
      subtitle: 'Accounts you opened with NyZen',
      icon: 'bankAccount',
      screen: 'BankAccountListScreen',
    },
  ];

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <Text style={styles.title}>Accounts</Text>
        <Text style={styles.subtitle}>Your money, in every currency</Text>

        <LinearGradient
          colors={['#062B27', '#00695D', '#14A58E']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.accountCard}
        >
          <View style={styles.accountTop}>
            <View style={styles.currencyTag}>
              <Text style={styles.currencyTagFlag}>{flagForCurrency(activeCurrency)}</Text>
              <Text style={styles.currencyTagText}>{CURRENCY_NAMES[activeCurrency] ?? activeCurrency}</Text>
            </View>
            <View style={styles.mainPill}>
              <Text style={styles.mainPillText}>{activeCurrency} account</Text>
            </View>
          </View>

          <Text style={styles.accountLabel}>Your balance</Text>
          <View style={styles.accountBalanceRow}>
            {summaryQuery.isLoading ? (
              <View style={styles.balanceSkeleton} />
            ) : (
              <Text style={styles.accountBalance} numberOfLines={1} adjustsFontSizeToFit>
                {showBalance ? formatCurrencyAmount(activeBalance, activeCurrency) : '••••••••'}
              </Text>
            )}
            <Pressable
              onPress={() => setShowBalance((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel={showBalance ? 'Hide balance' : 'Show balance'}
              hitSlop={10}
            >
              <AppIcon name={showBalance ? 'eye' : 'eyeOff'} size={22} color={colors.white} weight="regular" />
            </Pressable>
          </View>

          <View style={styles.accountFooter}>
            <View>
              <Text style={styles.footerLabel}>ZenTag</Text>
              <Text style={styles.footerValue}>{username ? `@${username}` : '—'}</Text>
            </View>
            <View style={styles.footerRight}>
              <Text style={styles.footerLabel}>All currencies</Text>
              <Text style={styles.footerValue}>
                {showBalance ? `≈ ${formatCurrencyAmount(totalBalance, activeCurrency)}` : '••••'}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.actionsRow}>
          {accountActions.map((action) => (
            <Pressable
              key={action.key}
              style={({ pressed }) => [
                styles.actionPill,
                action.primary && styles.actionPillPrimary,
                pressed && styles.pressed,
              ]}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <AppIcon name={action.icon} size={18} color={action.primary ? colors.white : colors.text} weight="bold" />
              <Text style={[styles.actionText, action.primary && styles.actionTextPrimary]}>{action.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Your balances</Text>
        <Text style={styles.sectionHint}>
          {heldCount > 1
            ? `You hold ${heldCount} currencies. Tap one to use it across the app.`
            : 'Each currency is its own balance. Convert to start holding another.'}
        </Text>
        <View style={styles.listCard}>
          {balances.map((item, index) => {
            const selected = item.code === activeCurrency;
            return (
              <Pressable
                key={item.code}
                style={({ pressed }) => [
                  styles.currencyRow,
                  index > 0 && styles.rowDivider,
                  pressed && styles.pressedRow,
                ]}
                onPress={() => {
                  if (!selected) void applyCurrency(item.code);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${CURRENCY_NAMES[item.code]}, ${formatCurrencyAmount(item.balance, item.code)}`}
              >
                <View style={styles.flagCircle}>
                  <Text style={styles.flagText}>{flagForCurrency(item.code)}</Text>
                </View>
                <View style={styles.currencyText}>
                  <Text style={styles.currencyName}>{CURRENCY_NAMES[item.code] ?? item.code}</Text>
                  <Text style={styles.currencyRate}>
                    {item.balance <= 0
                      ? 'No balance yet'
                      : selected || !showBalance
                        ? item.code
                        : `≈ ${formatCurrencyAmount(item.valueInActive, activeCurrency)}`}
                  </Text>
                </View>
                <Text style={styles.currencyAmount}>
                  {showBalance ? formatCurrencyAmount(item.balance, item.code) : '••••'}
                </Text>
                {selected ? <AppIcon name="checkCircle" size={18} color={colors.primary} weight="fill" /> : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.soonCard}>
          <View style={styles.soonIcon}>
            <AppIcon name="remittance" size={26} color={colors.primary} />
          </View>
          <View style={styles.soonText}>
            <View style={styles.soonPill}>
              <Text style={styles.soonPillText}>Coming soon</Text>
            </View>
            <Text style={styles.soonTitle}>Account details to get paid</Text>
            <Text style={styles.soonSubtitle}>
              Your own USD, EUR and GBP account details, so employers and clients abroad can pay you directly.
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Manage</Text>
        <View style={styles.listCard}>
          {manageRows.map((row, index) => (
            <Pressable
              key={row.key}
              style={({ pressed }) => [styles.manageRow, index > 0 && styles.rowDivider, pressed && styles.pressedRow]}
              onPress={() => navigation.navigate(row.screen)}
              accessibilityRole="button"
              accessibilityLabel={row.title}
            >
              <View style={styles.manageIcon}>
                <AppIcon name={row.icon} size={20} color={colors.primary} />
              </View>
              <View style={styles.currencyText}>
                <Text style={styles.manageTitle}>{row.title}</Text>
                <Text style={styles.manageSubtitle}>{row.subtitle}</Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.m,
      // Clears the Scan QR button that rises above the tab bar.
      paddingBottom: spacing.xxl * 2,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    pressedRow: {
      opacity: 0.7,
    },
    title: {
      fontSize: 26,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: 2,
      marginBottom: spacing.m + 4,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    accountCard: {
      borderRadius: radius.xl + 4,
      padding: spacing.l - 4,
    },
    accountTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    currencyTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    currencyTagFlag: {
      fontSize: 15,
    },
    currencyTagText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    mainPill: {
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: 'rgba(232,182,90,0.22)',
    },
    mainPillText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.accent,
    },
    accountLabel: {
      marginTop: spacing.l,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.72)',
    },
    accountBalanceRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
    },
    accountBalance: {
      flex: 1,
      fontSize: 34,
      fontFamily: fonts.bold,
      color: colors.white,
      letterSpacing: -0.5,
    },
    balanceSkeleton: {
      width: '55%',
      height: 36,
      borderRadius: radius.m,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    accountFooter: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    footerRight: {
      alignItems: 'flex-end',
    },
    footerLabel: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.65)',
    },
    footerValue: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.white,
      letterSpacing: 0.3,
    },
    actionsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionPill: {
      flex: 1,
      height: 46,
      borderRadius: radius.max,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionPillPrimary: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    actionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    actionTextPrimary: {
      color: colors.white,
    },
    sectionTitle: {
      marginTop: spacing.l,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionHint: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    listCard: {
      marginTop: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      paddingHorizontal: spacing.m - 2,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    currencyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.m - 4,
    },
    flagCircle: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    flagText: {
      fontSize: 22,
    },
    currencyText: {
      flex: 1,
      gap: 2,
    },
    currencyName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    currencyRate: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    currencyAmount: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    soonCard: {
      marginTop: spacing.m + 4,
      flexDirection: 'row',
      gap: spacing.m - 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? colors.primarySoft : '#EEF7F5',
      borderWidth: 1,
      borderColor: isDark ? colors.border : '#CFE8E2',
    },
    soonIcon: {
      width: 48,
      height: 48,
      borderRadius: radius.l,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    soonText: {
      flex: 1,
    },
    soonPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: colors.accentSoft,
      marginBottom: 6,
    },
    soonPillText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: isDark ? colors.accent : '#8A5A00',
    },
    soonTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    soonSubtitle: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    manageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.m - 4,
    },
    manageIcon: {
      width: 40,
      height: 40,
      borderRadius: radius.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    manageTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    manageSubtitle: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
