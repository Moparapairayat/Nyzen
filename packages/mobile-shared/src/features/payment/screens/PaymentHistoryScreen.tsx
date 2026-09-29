import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { HeaderIconButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { paymentApi } from '../api';
import { parseTxDate, txClock } from '../../transactions/txFormat';

type ThemeColors = typeof import('../../../ui/theme').lightColors;

type Payment = {
  reference: string;
  merchantKey: string;
  merchantName: string;
  username?: string;
  mobile?: string;
  avatarUrl?: string;
  amount: number;
  currency: string;
  saved: number;
  status: string;
  date: Date | null;
};

const PAGE = 100;

function toPayment(row: any): Payment {
  const party = row?.counterparty && typeof row.counterparty === 'object' ? row.counterparty : {};
  const username = String(party.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const mobile = String(party.mobile ?? '').trim();
  const name =
    String(party.name ?? party.display_name ?? '').trim() || (username ? `@${username}` : mobile) || 'Merchant';
  return {
    reference: String(row?.reference ?? row?.trx ?? row?.id ?? '').trim(),
    merchantKey: username || mobile || name,
    merchantName: name,
    username: username || undefined,
    mobile: mobile || undefined,
    avatarUrl: String(party.avatar_url ?? party.avatar ?? '').trim() || undefined,
    amount: Math.abs(Number(row?.source_total_debit ?? row?.net_amount ?? row?.amount ?? 0)) || 0,
    currency: String(row?.source_currency ?? row?.currency ?? 'USD').toUpperCase(),
    saved: Math.abs(Number(row?.coupon_discount ?? row?.discount ?? 0)) || 0,
    status: String(row?.status ?? '').toLowerCase(),
    date: parseTxDate(String(row?.created_at ?? row?.posted_at ?? '')),
  };
}

const failed = (payment: Payment) => /fail|cancel|reject|revers|declin/.test(payment.status);

const monthKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}`;

const dayLabel = (date: Date | null) => {
  if (!date) return 'Earlier';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

/** Money paid to shops and merchants, month by month: totals, where it went, and each payment. */
export function PaymentHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [monthOffset, setMonthOffset] = useState(0);
  const [merchantFilter, setMerchantFilter] = useState<string | null>(null);

  const historyQuery = useInfiniteQuery({
    queryKey: ['payment-history', 'screen'],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => paymentApi.getWalletPaymentHistory({ page: pageParam, limit: PAGE }),
    getNextPageParam: (last: any) => {
      const page = Number(last?.pagination?.current_page ?? 1);
      const lastPage = Number(last?.pagination?.last_page ?? 1);
      return page < lastPage ? page + 1 : undefined;
    },
  });

  const payments = useMemo(
    () =>
      (historyQuery.data?.pages ?? [])
        .flatMap((page: any) => (Array.isArray(page?.make_payments) ? page.make_payments : []))
        .map(toPayment),
    [historyQuery.data],
  );

  const month = useMemo(() => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - monthOffset);
    return date;
  }, [monthOffset]);
  const monthLabel = month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const inMonth = payments.filter((payment) => payment.date && monthKey(payment.date) === monthKey(month));
  const oldestLoaded = payments.length ? payments[payments.length - 1].date : null;
  const monthMayBeIncomplete = historyQuery.hasNextPage && (!oldestLoaded || oldestLoaded.getTime() >= month.getTime());

  const counted = inMonth.filter((payment) => !failed(payment));
  const totals = useMemo(() => {
    const map = new Map<string, number>();
    counted.forEach((payment) => map.set(payment.currency, (map.get(payment.currency) ?? 0) + payment.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [counted]);
  const mainCurrency = totals[0]?.[0] ?? 'USD';
  const saved = counted.filter((p) => p.currency === mainCurrency).reduce((sum, p) => sum + p.saved, 0);

  const merchants = useMemo(() => {
    const map = new Map<string, { payment: Payment; total: number; count: number }>();
    counted
      .filter((payment) => payment.currency === mainCurrency)
      .forEach((payment) => {
        const entry = map.get(payment.merchantKey) ?? { payment, total: 0, count: 0 };
        entry.total += payment.amount;
        entry.count += 1;
        map.set(payment.merchantKey, entry);
      });
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [counted, mainCurrency]);
  const topTotal = merchants[0]?.total ?? 0;

  const shown = merchantFilter ? inMonth.filter((payment) => payment.merchantKey === merchantFilter) : inMonth;
  const groups = useMemo(() => {
    const list: Array<{ label: string; items: Payment[] }> = [];
    shown.forEach((payment) => {
      const label = dayLabel(payment.date);
      const last = list[list.length - 1];
      if (last && last.label === label) last.items.push(payment);
      else list.push({ label, items: [payment] });
    });
    return list;
  }, [shown]);
  const filtered = merchantFilter ? merchants.find((item) => item.payment.merchantKey === merchantFilter) : null;

  const payAgain = (payment: Payment) => {
    haptics.select();
    navigation.navigate('PaymentAmountScreen', {
      merchant: { name: payment.merchantName, phone: payment.mobile ?? '', username: payment.username },
      merchantIdentifier: payment.username ? `@${payment.username}` : (payment.mobile ?? ''),
      currency: payment.currency,
    });
  };

  const stepMonth = (delta: number) => {
    haptics.select();
    setMerchantFilter(null);
    setMonthOffset((value) => Math.max(0, value + delta));
    if (delta > 0 && historyQuery.hasNextPage && !historyQuery.isFetchingNextPage) void historyQuery.fetchNextPage();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Payments"
        onBack={() => navigation.goBack()}
        right={
          <HeaderIconButton icon="payment" label="New payment" onPress={() => navigation.navigate('PaymentScreen')} />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface}
            refreshing={historyQuery.isRefetching && !historyQuery.isFetchingNextPage}
            onRefresh={() => void historyQuery.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.monthRow}>
          <Pressable
            onPress={() => stepMonth(1)}
            hitSlop={10}
            accessibilityLabel="Previous month"
            style={styles.monthArrow}
          >
            <AppIcon name="chevronLeft" size={18} color={colors.text} weight="bold" />
          </Pressable>
          <Text style={styles.monthText}>{monthLabel}</Text>
          <Pressable
            onPress={() => stepMonth(-1)}
            disabled={monthOffset === 0}
            hitSlop={10}
            accessibilityLabel="Next month"
            style={[styles.monthArrow, monthOffset === 0 && styles.dim]}
          >
            <AppIcon name="chevronRight" size={18} color={colors.text} weight="bold" />
          </Pressable>
        </View>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Spent at merchants</Text>
          <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrencyAmount(totals[0]?.[1] ?? 0, mainCurrency as any)}
          </Text>
          {totals.length > 1 ? (
            <Text style={styles.summaryOther}>
              +{' '}
              {totals
                .slice(1)
                .map(([code, value]) => formatCurrencyAmount(value, code as any))
                .join(' · ')}
            </Text>
          ) : null}
          <View style={styles.summaryStats}>
            <View style={styles.summaryStat}>
              <AppIcon name="billPay" size={14} color="rgba(255,255,255,0.85)" />
              <Text style={styles.summaryStatText}>
                {counted.length} {counted.length === 1 ? 'payment' : 'payments'}
              </Text>
            </View>
            {saved > 0 ? (
              <View style={styles.summaryStat}>
                <AppIcon name="tag" size={14} color="rgba(255,255,255,0.85)" weight="fill" />
                <Text style={styles.summaryStatText}>Saved {formatCurrencyAmount(saved, mainCurrency as any)}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {merchants.length > 1 && !merchantFilter ? (
          <>
            <Text style={styles.sectionTitle}>Where you paid</Text>
            <View style={styles.card}>
              {merchants.slice(0, 5).map((item, index) => (
                <Pressable
                  key={item.payment.merchantKey}
                  style={({ pressed }) => [styles.merchant, index > 0 && styles.divider, pressed && styles.pressed]}
                  onPress={() => {
                    haptics.select();
                    setMerchantFilter(item.payment.merchantKey);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Show payments to ${item.payment.merchantName}`}
                >
                  <UserAvatar
                    user={{ avatar_url: item.payment.avatarUrl } as any}
                    name={item.payment.merchantName}
                    size={36}
                  />
                  <View style={styles.flex}>
                    <View style={styles.merchantTop}>
                      <Text style={styles.merchantName} numberOfLines={1}>
                        {item.payment.merchantName}
                      </Text>
                      <Text style={styles.merchantTotal}>{formatCurrencyAmount(item.total, mainCurrency as any)}</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${Math.max(4, Math.round((item.total / (topTotal || 1)) * 100))}%` },
                        ]}
                      />
                    </View>
                    <Text style={styles.merchantMeta}>
                      {item.count} {item.count === 1 ? 'payment' : 'payments'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {filtered ? (
          <View style={styles.filterBar}>
            <UserAvatar
              user={{ avatar_url: filtered.payment.avatarUrl } as any}
              name={filtered.payment.merchantName}
              size={40}
            />
            <View style={styles.flex}>
              <Text style={styles.merchantName} numberOfLines={1}>
                {filtered.payment.merchantName}
              </Text>
              <Text style={styles.merchantMeta}>
                {formatCurrencyAmount(filtered.total, mainCurrency as any)} · {filtered.count}{' '}
                {filtered.count === 1 ? 'payment' : 'payments'}
              </Text>
            </View>
            <Pressable style={styles.payAgain} onPress={() => payAgain(filtered.payment)} accessibilityRole="button">
              <Text style={styles.payAgainText}>Pay again</Text>
            </Pressable>
            <Pressable onPress={() => setMerchantFilter(null)} hitSlop={10} accessibilityLabel="Show all payments">
              <AppIcon name="close" size={16} color={colors.muted} weight="bold" />
            </Pressable>
          </View>
        ) : null}

        {historyQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : groups.length ? (
          groups.map((group) => (
            <View key={group.label}>
              <Text style={styles.dayLabel}>{group.label}</Text>
              <View style={styles.card}>
                {group.items.map((payment, index) => {
                  const bad = failed(payment);
                  return (
                    <Pressable
                      key={payment.reference || index}
                      style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.pressed]}
                      onPress={() =>
                        payment.reference
                          ? navigation.navigate('TransactionDetailsScreen', {
                              txReference: payment.reference,
                              preferRemoteDetails: true,
                            })
                          : undefined
                      }
                      onLongPress={() => payAgain(payment)}
                      accessibilityRole="button"
                      accessibilityHint="Long press to pay again"
                    >
                      <UserAvatar
                        user={{ avatar_url: payment.avatarUrl } as any}
                        name={payment.merchantName}
                        size={40}
                      />
                      <View style={styles.flex}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {payment.merchantName}
                        </Text>
                        <Text style={[styles.rowMeta, bad && styles.rowBad]}>
                          {[txClock(payment.date), bad ? 'Failed' : payment.saved > 0 ? 'Coupon used' : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <Text style={[styles.rowAmount, bad && styles.rowAmountBad]}>
                        −{formatCurrencyAmount(payment.amount, payment.currency as any)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        ) : (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name="store" size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {monthMayBeIncomplete ? 'Loading older payments…' : `No payments in ${monthLabel.split(' ')[0]}`}
            </Text>
            {!monthMayBeIncomplete && monthOffset === 0 ? (
              <Pressable style={styles.emptyButton} onPress={() => navigation.navigate('PaymentScreen')}>
                <Text style={styles.payAgainText}>Make a payment</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {monthMayBeIncomplete && groups.length ? (
          <Pressable
            style={styles.more}
            onPress={() => void historyQuery.fetchNextPage()}
            disabled={historyQuery.isFetchingNextPage}
            accessibilityRole="button"
          >
            {historyQuery.isFetchingNextPage ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.moreText}>Load more</Text>
            )}
          </Pressable>
        ) : null}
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
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.75,
    },
    dim: {
      opacity: 0.3,
    },
    monthRow: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    monthArrow: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    monthText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    summary: {
      marginTop: spacing.m,
      padding: spacing.m + 2,
      borderRadius: radius.xl,
      backgroundColor: isDark ? '#0A2A26' : '#01443D',
    },
    summaryLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    summaryValue: {
      marginTop: 4,
      fontSize: 32,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    summaryOther: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.75)',
    },
    summaryStats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    summaryStat: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    summaryStatText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    sectionTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    card: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    divider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    merchant: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    merchantTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    merchantName: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    merchantTotal: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    merchantMeta: {
      marginTop: 3,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    barTrack: {
      marginTop: 6,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
      overflow: 'hidden',
    },
    barFill: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
    filterBar: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    payAgain: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    payAgainText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    dayLabel: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 4,
    },
    rowName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowBad: {
      color: colors.danger,
    },
    rowAmount: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowAmountBad: {
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    loading: {
      paddingVertical: spacing.xl,
      alignItems: 'center',
    },
    empty: {
      marginTop: spacing.xl,
      alignItems: 'center',
    },
    emptyIcon: {
      width: 60,
      height: 60,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.m,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyButton: {
      marginTop: spacing.m,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    more: {
      marginTop: spacing.m,
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
    },
    moreText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
