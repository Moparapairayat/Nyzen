import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { getActiveCurrency } from '../../../lib/money/currencyStore';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { walletApi } from '../../../lib/api/wallet';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  buildTransactionRouteParams,
  dayGroupsOf,
  dedupeRows,
  defaultCategoryOptions,
  defaultOrderOptions,
  defaultStatusOptions,
  HistoryPreset,
  HistoryTransaction,
  mapHistoryTransaction,
  Month,
  MONTH_NAMES,
  monthRange,
  QUICK_FILTERS,
  totalsOf,
  WalletHistoryResponse,
} from '../history';
import { TransactionRow } from '../components/TransactionRow';
import { HistoryFilterSheet, HistorySearch, MoneyInOut, PeriodBar } from '../components/HistoryParts';
import { parseTxDate, statusTone } from '../txFormat';

export function TransactionHistoryScreen({ preset: presetProp }: { preset?: HistoryPreset } = {}) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const preset: HistoryPreset = presetProp ?? route.params?.preset ?? {};
  const presetType = preset.type;

  const [filterVisible, setFilterVisible] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDirection, setSelectedDirection] = useState<string>(preset.direction ?? 'all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState('latest');
  const [selectedCurrency, setSelectedCurrency] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  // null is all time; otherwise one calendar month.
  const [period, setPeriod] = useState<Month | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<HistoryTransaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
    setRows([]);
  }, [
    activeCurrency,
    searchTerm,
    selectedCategory,
    selectedDirection,
    selectedStatus,
    selectedOrder,
    selectedCurrency,
    period,
  ]);

  const queryParams = useMemo(
    () => ({
      page,
      limit: 50,
      type: presetType,
      category: selectedCategory,
      direction: selectedDirection,
      status: selectedStatus,
      order: selectedOrder,
      currency: selectedCurrency === 'all' ? undefined : selectedCurrency,
      search: searchTerm || undefined,
      display_currency: activeCurrency,
      ...(period ? monthRange(period) : {}),
    }),
    [
      page,
      presetType,
      selectedCategory,
      selectedDirection,
      selectedStatus,
      selectedOrder,
      selectedCurrency,
      searchTerm,
      activeCurrency,
      period,
    ],
  );

  const historyQuery = useQuery({
    queryKey: ['wallet-transactions-history', queryParams],
    queryFn: () => walletApi.getWalletTransactions(queryParams) as Promise<WalletHistoryResponse>,
    staleTime: 15_000,
  });

  const response = historyQuery.data;
  const pageRows = useMemo(
    () => (Array.isArray(response?.transactions) ? response.transactions.map(mapHistoryTransaction) : []),
    [response?.transactions],
  );

  useEffect(() => {
    if (!response) return;
    setRows((previous) => (page === 1 ? pageRows : dedupeRows([...previous, ...pageRows])));
  }, [response, page, pageRows]);

  const now = new Date();
  const thisMonth: Month = { year: now.getFullYear(), month: now.getMonth() };
  const periodLabel = period
    ? `${MONTH_NAMES[period.month]}${period.year === thisMonth.year ? '' : ` ${period.year}`}`
    : 'All time';

  // Until the server narrows by date itself, the month is cut from what has loaded.
  const serverHasPeriod = Boolean((response as any)?.applied?.from);
  const inPeriod = (item: HistoryTransaction) => {
    if (!period) return true;
    const date = parseTxDate(item.createdAt);
    return Boolean(date && date.getFullYear() === period.year && date.getMonth() === period.month);
  };
  const periodRows = period && !serverHasPeriod ? rows.filter(inPeriod) : rows;
  const localTotals = useMemo(() => totalsOf(periodRows), [periodRows]);

  const summary =
    period && !serverHasPeriod ? { ...(response?.summary ?? {}), ...localTotals } : (response?.summary ?? {});
  const displayCurrency =
    String(summary.display_currency ?? activeCurrency)
      .trim()
      .toUpperCase() || activeCurrency;
  const categoryOptions =
    Array.isArray(response?.filters?.categories) && response?.filters?.categories.length
      ? response.filters.categories
      : defaultCategoryOptions;
  const statusOptions =
    Array.isArray(response?.filters?.statuses) && response?.filters?.statuses.length
      ? response.filters.statuses
      : defaultStatusOptions;
  const orderOptions =
    Array.isArray(response?.filters?.order) && response?.filters?.order.length
      ? response.filters.order
      : defaultOrderOptions;

  // Pending and failed items get their own card while nothing narrows the list.
  const needsAttention = useMemo(
    () =>
      selectedStatus === 'all' ? periodRows.filter((item) => statusTone(item.status) !== 'success').slice(0, 4) : [],
    [periodRows, selectedStatus],
  );
  const attentionReferences = useMemo(() => new Set(needsAttention.map((item) => item.reference)), [needsAttention]);

  const dayGroups = useMemo(
    () => dayGroupsOf(periodRows.filter((item) => !attentionReferences.has(item.reference))),
    [attentionReferences, periodRows],
  );

  const errorText = historyQuery.isError
    ? extractApiErrorMessage(historyQuery.error, 'Failed to load transaction history.')
    : null;
  const canLoadMore = Number(response?.pagination?.current_page ?? 1) < Number(response?.pagination?.last_page ?? 1);

  // Cutting a month out locally: keep fetching older pages until the list reaches past its start.
  const oldestLoaded = rows.length ? parseTxDate(rows[rows.length - 1].createdAt) : null;
  const needsOlder =
    Boolean(period) &&
    !serverHasPeriod &&
    canLoadMore &&
    selectedOrder === 'latest' &&
    (!oldestLoaded || (period ? oldestLoaded >= new Date(period.year, period.month, 1) : false));
  useEffect(() => {
    if (needsOlder && !historyQuery.isFetching) setPage((current) => current + 1);
  }, [needsOlder, historyQuery.isFetching]);
  const quickKey =
    QUICK_FILTERS.find((item) => item.direction === selectedDirection && item.status === selectedStatus)?.key ?? null;
  const advancedCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedCurrency !== 'all' ? 1 : 0) +
    (selectedOrder !== 'latest' ? 1 : 0) +
    (quickKey === null ? 1 : 0);

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedDirection(preset.direction ?? 'all');
    setSelectedStatus('all');
    setSelectedOrder('latest');
    setSelectedCurrency('all');
    setSearchInput('');
    setSearchTerm('');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    setPage(1);
    await historyQuery.refetch();
    setRefreshing(false);
  };

  // The next page loads by itself as the list nears its end.
  const loadMore = () => {
    if (canLoadMore && !historyQuery.isFetching) setPage((current) => current + 1);
  };
  const onScroll = (event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 480) loadMore();
  };

  const openDetails = (item: HistoryTransaction) =>
    navigation.navigate(item.detailScreen, buildTransactionRouteParams(item));

  const title = preset.title ?? 'Transactions';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerSide}>
          {navigation.canGoBack() ? (
            <Pressable
              style={styles.headerButton}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={6}
            >
              <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={[styles.headerSide, styles.headerSideEnd]}>
          <Pressable
            style={styles.headerButton}
            onPress={() => navigation.navigate('StatementScreen')}
            accessibilityRole="button"
            accessibilityLabel="Statements"
            hitSlop={6}
          >
            <AppIcon name="statement" size={20} color={colors.text} weight="regular" />
          </Pressable>
          <Pressable
            style={styles.headerButton}
            onPress={() => setFilterVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Filters"
            hitSlop={6}
          >
            <AppIcon name="filter" size={20} color={colors.text} weight="regular" />
            {advancedCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{advancedCount}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={200}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <HistorySearch value={searchInput} onChange={setSearchInput} />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickRow}
          keyboardShouldPersistTaps="handled"
        >
          {QUICK_FILTERS.map((item) => {
            const active = quickKey === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.quick, active && styles.quickActive]}
                onPress={() => {
                  setSelectedDirection(item.direction);
                  setSelectedStatus(item.status);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.quickText, active && styles.quickTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
          {selectedCurrency !== 'all' ? (
            <Pressable
              style={[styles.quick, styles.quickActive]}
              onPress={() => setSelectedCurrency('all')}
              accessibilityRole="button"
            >
              <Text style={[styles.quickText, styles.quickTextActive]}>{selectedCurrency}</Text>
              <AppIcon name="close" size={12} color={colors.white} weight="bold" />
            </Pressable>
          ) : null}
        </ScrollView>

        <PeriodBar period={period} label={periodLabel} onChange={setPeriod} />

        <MoneyInOut
          totalIn={Number(summary.total_in ?? 0)}
          totalOut={Number(summary.total_out ?? 0)}
          currency={displayCurrency}
        />

        {errorText ? (
          <Pressable style={styles.errorBanner} onPress={() => void historyQuery.refetch()} accessibilityRole="button">
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{errorText}</Text>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}

        {needsAttention.length ? (
          <>
            <View style={styles.groupHead}>
              <Text style={styles.groupTitle}>Needs attention</Text>
              <Text style={styles.groupMeta}>{needsAttention.length}</Text>
            </View>
            <View style={[styles.listCard, styles.attentionCard]}>
              {needsAttention.map((item, index) => (
                <View key={`${item.reference}-${item.id}`}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <TransactionRow tx={item} onPress={() => openDetails(item)} />
                </View>
              ))}
            </View>
          </>
        ) : null}

        {(historyQuery.isLoading && !rows.length) || (needsOlder && !periodRows.length) ? (
          <View style={styles.listCard}>
            {[0, 1, 2, 3].map((item) => (
              <View key={item} style={styles.skeletonRow}>
                <View style={styles.skeletonIcon} />
                <View style={styles.skeletonText}>
                  <View style={[styles.skeletonBar, { width: '55%' }]} />
                  <View style={[styles.skeletonBar, styles.skeletonThin, { width: '35%' }]} />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {!historyQuery.isLoading && !periodRows.length && !needsOlder && !errorText ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon
                name={searchTerm ? 'search' : period ? 'calendar' : 'history'}
                size={26}
                color={colors.primary}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {searchTerm || advancedCount || quickKey !== 'all'
                ? 'Nothing matches'
                : period
                  ? `Nothing in ${periodLabel}`
                  : 'No transactions yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {searchTerm || advancedCount || quickKey !== 'all'
                ? 'Try another search or clear the filters.'
                : period
                  ? 'Try another month, or tap the month to see all time.'
                  : 'Money you add, send or spend will show up here.'}
            </Text>
            {searchTerm || advancedCount || quickKey !== 'all' ? (
              <Pressable style={styles.emptyAction} onPress={resetFilters} accessibilityRole="button">
                <Text style={styles.emptyActionText}>Clear filters</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {dayGroups.map((group) => (
          <View key={group.title}>
            <View style={styles.groupHead}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              {group.total ? (
                <Text style={[styles.groupTotal, group.total.startsWith('+') && { color: colors.success }]}>
                  {group.total}
                </Text>
              ) : null}
            </View>
            <View style={styles.listCard}>
              {group.items.map((item, index) => (
                <View key={`${item.reference}-${item.id}`}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <TransactionRow tx={item} timeStyle="clock" onPress={() => openDetails(item)} />
                </View>
              ))}
            </View>
          </View>
        ))}

        {canLoadMore ? (
          <Pressable
            style={styles.loadMore}
            onPress={loadMore}
            disabled={historyQuery.isFetching}
            accessibilityRole="button"
          >
            {historyQuery.isFetching ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.loadMoreText}>Show more</Text>
            )}
          </Pressable>
        ) : rows.length > 8 && !historyQuery.isFetching ? (
          <Text style={styles.endText}>That's everything</Text>
        ) : null}
      </ScrollView>

      <HistoryFilterSheet
        visible={filterVisible}
        onClose={() => setFilterVisible(false)}
        onReset={resetFilters}
        currency={{ value: selectedCurrency, onChange: setSelectedCurrency }}
        category={
          presetType ? undefined : { value: selectedCategory, options: categoryOptions, onChange: setSelectedCategory }
        }
        status={{ value: selectedStatus, options: statusOptions, onChange: setSelectedStatus }}
        order={{ value: selectedOrder, options: orderOptions, onChange: setSelectedOrder }}
      />
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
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
    headerSide: {
      width: 96,
      flexDirection: 'row',
      gap: spacing.s,
    },
    headerSideEnd: {
      justifyContent: 'flex-end',
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    filterBadge: {
      position: 'absolute',
      top: -3,
      right: -3,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.background,
    },
    filterBadgeText: {
      fontSize: 10,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    quickRow: {
      marginTop: spacing.s + 4,
      gap: spacing.s,
      paddingRight: spacing.m,
    },
    quick: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.m,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    quickActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    quickText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    quickTextActive: {
      color: colors.white,
    },
    errorBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    retryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    groupHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    groupTitle: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    groupTotal: {
      marginLeft: 'auto',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    endText: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    groupMeta: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.warning,
    },
    listCard: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    attentionCard: {
      borderColor: isDark ? 'rgba(251,191,36,0.35)' : '#F6D9A6',
    },
    divider: {
      height: 1,
      marginLeft: 44 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    skeletonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    skeletonIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonText: {
      flex: 1,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      marginTop: spacing.xl,
      alignItems: 'center',
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    emptyAction: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.l,
      height: 40,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyActionText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    loadMore: {
      marginTop: spacing.m,
      height: 46,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    loadMoreText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
