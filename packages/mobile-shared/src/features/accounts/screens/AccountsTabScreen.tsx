import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQueries, useQuery } from '@tanstack/react-query';
import { AppIcon, AppIconName } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  CurrencyCode,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import { accountsApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { useTabBarSpace } from '../../home/tabBarSpace';
import { useBalancesHidden } from '../../../lib/storage/balancePrivacy';
import { haptics } from '../../../lib/device/haptics';
import {
  type HistoryTransaction,
  buildTransactionRouteParams,
  mapHistoryTransaction,
} from '../../transactions/screens/TransactionHistoryScreen';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import { AccountCards } from '../components/AccountCards';
import { type AccountDetailsState, DETAIL_CURRENCIES, accountDetailsState } from '../accountKit';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const DETAIL_BADGES: Partial<
  Record<AccountDetailsState, { label: string; icon: AppIconName; tone: 'ok' | 'wait' | 'bad' }>
> = {
  ready: { label: 'Ready', icon: 'checkCircle', tone: 'ok' },
  requested: { label: 'Requested', icon: 'clock', tone: 'wait' },
  review: { label: 'In review', icon: 'clock', tone: 'wait' },
  declined: { label: 'Declined', icon: 'alertCircle', tone: 'bad' },
};

const detailTone = (colors: ThemeColors, isDark: boolean, tone: 'ok' | 'wait' | 'bad') =>
  tone === 'ok'
    ? { bg: colors.primarySoft, fg: colors.primary }
    : tone === 'wait'
      ? { bg: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7', fg: isDark ? colors.warning : '#B45309' }
      : { bg: isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC', fg: colors.danger };

type CurrencyBalance = {
  code: CurrencyCode;
  balance: number;
  /** The same balance valued in the selected currency, for comparison. */
  valueInActive: number;
};

const SUPPORTED_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];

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
  const [hidden, setHidden] = useBalancesHidden();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletSummary(),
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

  const user = session?.user;
  const username = String(user?.username ?? '')
    .trim()
    .replace(/^@+/, '');

  // The last few movements, so the tab answers "what happened lately" without another tap.
  const recentQuery = useQuery({
    queryKey: ['wallet-transactions-history', { page: 1, limit: 3, display_currency: activeCurrency, recent: true }],
    queryFn: () => walletApi.getWalletTransactions({ page: 1, limit: 3, display_currency: activeCurrency }),
  });
  const recent: HistoryTransaction[] = (
    Array.isArray(recentQuery.data?.transactions) ? recentQuery.data.transactions : []
  )
    .slice(0, 3)
    .map(mapHistoryTransaction);

  // Where each currency's account details stand, shared with the details screen's cache.
  const detailCodes = DETAIL_CURRENCIES;
  const detailQueries = useQueries({
    queries: detailCodes.map((code) => ({
      queryKey: ['account-details', code],
      queryFn: () => accountsApi.getAccountDetails(code),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const detailStates = detailCodes.map((code, index) => ({
    code,
    state: accountDetailsState(code, detailQueries[index]?.data),
  }));
  const readyCount = detailStates.filter((item) => item.state === 'ready').length;
  const waitingCount = detailStates.filter((item) => item.state === 'requested' || item.state === 'review').length;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([summaryQuery.refetch(), recentQuery.refetch()]);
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

        <AccountCards
          balances={balances.map((item) => {
            const row = rowFor(item.code);
            const hint = String(row?.account_number ?? row?.wallet_number ?? '').replace(/\s+/g, '');
            return {
              code: item.code,
              balance: item.balance,
              valueInMain: item.code === activeCurrency ? item.balance : item.valueInActive,
              accountHint: hint.length >= 4 ? hint.slice(-4) : undefined,
            };
          })}
          mainCurrency={activeCurrency}
          total={totalBalance}
          hidden={hidden}
          onToggleHidden={() => setHidden(!hidden)}
          zenTag={username ? `@${username}` : undefined}
          loading={summaryQuery.isLoading}
          onOpen={(code) => navigation.navigate('CurrencyBalanceScreen', { code })}
        />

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

        <Pressable
          style={({ pressed }) => [styles.soonCard, pressed && styles.pressed]}
          onPress={() =>
            navigation.navigate('AccountDetailsScreen', {
              code: DETAIL_CURRENCIES.includes(activeCurrency) ? activeCurrency : 'USD',
            })
          }
          accessibilityRole="button"
        >
          <View style={styles.soonIcon}>
            <AppIcon name="bankAccount" size={26} color={colors.primary} />
          </View>
          <View style={styles.soonText}>
            <Text style={styles.soonTitle}>Account details to get paid</Text>
            <Text style={styles.soonSubtitle}>
              {readyCount
                ? 'Tap a currency to see, copy or share your details.'
                : waitingCount
                  ? "Your request is being reviewed. We'll notify you when your details are ready."
                  : 'Your own USD, GBP and BDT account details, so employers and clients can pay you by bank transfer.'}
            </Text>
            <View style={styles.detailFlags}>
              {detailStates.map(({ code, state }) => {
                const badge = DETAIL_BADGES[state];
                const tone = badge ? detailTone(colors, isDark, badge.tone) : null;
                return (
                  <Pressable
                    key={code}
                    style={[styles.detailFlag, tone && { backgroundColor: tone.bg }]}
                    onPress={() => navigation.navigate('AccountDetailsScreen', { code })}
                    accessibilityRole="button"
                    accessibilityLabel={`${code} account details${badge ? `, ${badge.label}` : ''}`}
                    hitSlop={4}
                  >
                    <Text style={styles.detailFlagEmoji}>{flagForCurrency(code)}</Text>
                    <Text style={[styles.detailFlagText, tone && { color: tone.fg }]}>{code}</Text>
                    {badge && tone ? (
                      <>
                        <AppIcon name={badge.icon} size={11} color={tone.fg} weight="fill" />
                        <Text style={[styles.detailFlagState, { color: tone.fg }]}>{badge.label}</Text>
                      </>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
          <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
        </Pressable>

        <View style={styles.recentHead}>
          <Text style={[styles.sectionTitle, styles.recentTitle]}>Recent activity</Text>
          {recent.length ? (
            <Pressable
              onPress={() => navigation.navigate('TransactionHistoryScreen')}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.listCard, styles.recentCard]}>
          {recentQuery.isLoading ? (
            <View style={styles.recentEmpty}>
              <Text style={styles.manageSubtitle}>Loading…</Text>
            </View>
          ) : recent.length === 0 ? (
            <View style={styles.recentEmpty}>
              <Text style={styles.manageSubtitle}>Money you add, send or spend will show up here.</Text>
            </View>
          ) : (
            recent.map((item, index) => (
              <View key={`${item.reference}-${item.id}`}>
                {index > 0 ? <View style={styles.recentDivider} /> : null}
                <TransactionRow
                  tx={item}
                  onPress={() => navigation.navigate(item.detailScreen, buildTransactionRouteParams(item))}
                />
              </View>
            ))
          )}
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
    detailFlags: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: spacing.s - 2,
      rowGap: 6,
    },
    detailFlag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
    },
    detailFlagEmoji: {
      fontSize: 13,
    },
    detailFlagText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    detailFlagState: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    recentHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.l,
    },
    recentTitle: {
      marginTop: 0,
    },
    seeAll: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    recentCard: {
      paddingVertical: spacing.xs,
    },
    recentDivider: {
      height: 1,
      marginLeft: 44 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    recentEmpty: {
      paddingVertical: spacing.m,
      alignItems: 'center',
    },
    soonCard: {
      marginTop: spacing.m + 4,
      alignItems: 'center',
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
