import React, { useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { useBalancesHidden } from '../../../lib/storage/balancePrivacy';
import {
  type CurrencyCode,
  applyCurrency,
  formatCurrencyAmount,
  getCurrencySnapshot,
  subscribeCurrency,
} from '../../../lib/money/currencyStore';
import { walletApi } from '../../../lib/api/wallet';
import {
  type HistoryTransaction,
  buildTransactionRouteParams,
  mapHistoryTransaction,
} from '../../transactions/history';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import { parseTxDate, txDayLabel } from '../../transactions/txFormat';
import { CURRENCY_NAMES, SUPPORTED_CURRENCIES, flagForCurrency } from '../accountKit';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

/** One currency balance: what is in it, what moved through it, and what you can do with it. */
export function CurrencyBalanceScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);
  const [hidden, setHidden] = useBalancesHidden();
  const code = (
    SUPPORTED_CURRENCIES.includes(String(route.params?.code ?? '').toUpperCase() as CurrencyCode)
      ? String(route.params.code).toUpperCase()
      : activeCurrency
  ) as CurrencyCode;
  const sessionUserId = String(session?.user?.id ?? 'guest');

  const summaryQuery = useQuery({
    queryKey: ['wallet-summary', sessionUserId, activeCurrency],
    queryFn: () => walletApi.getWalletSummary(activeCurrency),
  });
  const row = (Array.isArray(summaryQuery.data?.wallets) ? summaryQuery.data.wallets : []).find(
    (item: any) => String(item?.currency ?? '').toUpperCase() === code,
  );
  const balance = Number(row?.available_balance ?? row?.balance ?? 0) || 0;
  const valueInActive = Number(row?.display_balance ?? 0) || 0;
  const isMain = code === activeCurrency;

  const historyQuery = useQuery({
    queryKey: ['wallet-transactions-history', { currency: code, limit: 30, page: 1, display_currency: code }],
    queryFn: () => walletApi.getWalletTransactions({ currency: code, limit: 30, page: 1, display_currency: code }),
  });
  const items: HistoryTransaction[] = useMemo(
    () =>
      (Array.isArray(historyQuery.data?.transactions) ? historyQuery.data.transactions : []).map(mapHistoryTransaction),
    [historyQuery.data],
  );
  const totalIn = Number(historyQuery.data?.summary?.total_in ?? 0) || 0;
  const totalOut = Number(historyQuery.data?.summary?.total_out ?? 0) || 0;

  const groups = useMemo(() => {
    const out: Array<{ title: string; items: HistoryTransaction[] }> = [];
    items.forEach((item) => {
      const title = txDayLabel(parseTxDate(item.createdAt));
      const last = out[out.length - 1];
      if (last && last.title === title) last.items.push(item);
      else out.push({ title, items: [item] });
    });
    return out;
  }, [items]);

  const actions: Array<{ key: string; label: string; icon: AppIconName; onPress: () => void; primary?: boolean }> = [
    {
      key: 'add',
      label: 'Add',
      icon: 'addMoney',
      primary: true,
      onPress: () => navigation.navigate('AddMoneyScreen', { currency: code }),
    },
    {
      key: 'convert',
      label: 'Convert',
      icon: 'transfer',
      onPress: () => navigation.navigate('ConvertScreen', { from: code }),
    },
    { key: 'send', label: 'Send', icon: 'send', onPress: () => navigation.navigate('SendMoneyScreen') },
    {
      key: 'details',
      label: 'Details',
      icon: 'bankAccount',
      onPress: () => navigation.navigate('AccountDetailsScreen', { code }),
    },
  ];

  const refresh = () => Promise.all([summaryQuery.refetch(), historyQuery.refetch()]);

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title={`${code} balance`} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={historyQuery.isRefetching}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.flagCircle}>
            <Text style={styles.flag}>{flagForCurrency(code)}</Text>
          </View>
          <Text style={styles.name}>{CURRENCY_NAMES[code] ?? code}</Text>
          <View style={styles.balanceRow}>
            {summaryQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit>
                {hidden ? '••••••' : formatCurrencyAmount(balance, code)}
              </Text>
            )}
            <Pressable
              onPress={() => {
                haptics.select();
                setHidden(!hidden);
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            >
              <AppIcon name={hidden ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
            </Pressable>
          </View>
          {!isMain && valueInActive > 0 && !hidden ? (
            <Text style={styles.equiv}>≈ {formatCurrencyAmount(valueInActive, activeCurrency)}</Text>
          ) : null}
          {isMain ? (
            <View style={styles.mainTag}>
              <AppIcon name="checkCircle" size={13} color={colors.primary} weight="fill" />
              <Text style={styles.mainTagText}>Main currency</Text>
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.makeMain, pressed && styles.pressed]}
              onPress={() => {
                haptics.select();
                void applyCurrency(code);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.makeMainText}>Use as main currency</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.actions}>
          {actions.map((action) => (
            <Pressable
              key={action.key}
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              onPress={() => {
                haptics.tap();
                action.onPress();
              }}
              accessibilityRole="button"
            >
              <View style={[styles.actionCircle, action.primary && styles.actionCirclePrimary]}>
                <AppIcon name={action.icon} size={22} color={action.primary ? colors.white : colors.primary} />
              </View>
              <Text style={styles.actionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>

        {items.length ? (
          <View style={styles.flow}>
            <View style={styles.flowSide}>
              <Text style={styles.flowLabel}>Money in</Text>
              <Text style={[styles.flowValue, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit>
                {hidden ? '••••' : `+${formatCurrencyAmount(totalIn, code)}`}
              </Text>
            </View>
            <View style={styles.flowDivider} />
            <View style={styles.flowSide}>
              <Text style={styles.flowLabel}>Money out</Text>
              <Text style={styles.flowValue} numberOfLines={1} adjustsFontSizeToFit>
                {hidden ? '••••' : `−${formatCurrencyAmount(totalOut, code)}`}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>Activity in {code}</Text>
          {items.length ? (
            <Pressable
              onPress={() => navigation.navigate('TransactionHistoryScreen')}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          ) : null}
        </View>

        {historyQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name="history" size={24} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Nothing in {code} yet</Text>
            <Text style={styles.emptyBody}>Add or convert money into {code} and it will show up here.</Text>
          </View>
        ) : (
          groups.map((group) => (
            <View key={group.title}>
              <Text style={styles.dayTitle}>{group.title}</Text>
              <View style={styles.listCard}>
                {group.items.map((item, index) => (
                  <View key={`${item.reference}-${item.id}`}>
                    {index > 0 ? <View style={styles.divider} /> : null}
                    <TransactionRow
                      tx={item}
                      timeStyle="clock"
                      onPress={() => navigation.navigate(item.detailScreen, buildTransactionRouteParams(item))}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>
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
      opacity: 0.8,
      transform: [{ scale: 0.97 }],
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
    },
    flagCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    flag: {
      fontSize: 34,
    },
    name: {
      marginTop: spacing.s + 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceRow: {
      marginTop: 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '100%',
    },
    balance: {
      flexShrink: 1,
      fontSize: 40,
      lineHeight: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    equiv: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    mainTag: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    mainTagText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    makeMain: {
      marginTop: spacing.s + 2,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.border,
    },
    makeMainText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    actions: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'space-around',
    },
    action: {
      width: 72,
      alignItems: 'center',
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionCirclePrimary: {
      backgroundColor: colors.primary,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    flow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    flowSide: {
      flex: 1,
      alignItems: 'center',
    },
    flowDivider: {
      width: 1,
      alignSelf: 'stretch',
      backgroundColor: colors.borderLight,
    },
    flowLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    flowValue: {
      marginTop: 2,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionHead: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    seeAll: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    dayTitle: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    listCard: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    divider: {
      height: 1,
      marginLeft: 44 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    loading: {
      paddingVertical: spacing.xl,
      alignItems: 'center',
    },
    empty: {
      marginTop: spacing.m,
      alignItems: 'center',
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
  });
