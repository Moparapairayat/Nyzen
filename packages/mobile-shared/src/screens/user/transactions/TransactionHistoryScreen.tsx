import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import type { TransactionItem } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';
import { TransactionRow, parseTxDate, statusTone, txDayLabel } from './TransactionRow';

type HistoryFilterOption = {
  value: string;
  label: string;
  count?: number;
};

type WalletHistoryResponse = {
  transactions?: Record<string, any>[];
  summary?: Record<string, any>;
  filters?: {
    categories?: HistoryFilterOption[];
    directions?: HistoryFilterOption[];
    statuses?: HistoryFilterOption[];
    order?: HistoryFilterOption[];
  };
  pagination?: {
    current_page?: number;
    last_page?: number;
    total?: number;
    per_page?: number;
  };
};

export type HistoryTransaction = {
  id: string;
  reference: string;
  title: string;
  subtitle: string;
  note?: string;
  createdAt?: string;
  amount: number;
  signedAmount: number;
  currency: string;
  direction: 'credit' | 'debit';
  icon: string;
  /** Merchant, biller or operator logo when the provider supplies one. */
  logoUrl?: string;
  counterparty?: { type?: string; name?: string; avatarUrl?: string };
  status?: string;
  detailScreen: string;
  detailReference: string;
  raw: TransactionItem & { currency?: string };
};

/** Fixed filters for a history of one kind, e.g. only money sent. */
export type HistoryPreset = {
  type?: string;
  direction?: 'all' | 'credit' | 'debit';
  title?: string;
};

const defaultCategoryOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'payments', label: 'Payments' },
  { value: 'banking', label: 'Banking' },
  { value: 'growth', label: 'Growth' },
];

const defaultStatusOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
];

const defaultOrderOptions: HistoryFilterOption[] = [
  { value: 'latest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

const CURRENCY_OPTIONS = ['all', 'USD', 'EUR', 'GBP', 'BDT'];

const QUICK_FILTERS: Array<{ key: string; label: string; direction: string; status: string }> = [
  { key: 'all', label: 'All', direction: 'all', status: 'all' },
  { key: 'in', label: 'Money in', direction: 'credit', status: 'all' },
  { key: 'out', label: 'Money out', direction: 'debit', status: 'all' },
  { key: 'pending', label: 'Pending', direction: 'all', status: 'pending' },
];

const knownDetailScreens = new Set([
  'TransactionDetailsScreen',
  'BankTransferTransactionDetailsScreen',
  'RemittanceTransactionDetailsScreen',
  'DonationTransactionDetailsScreen',
  'GiftDetailsScreen',
  'MfsTransactionDetailsScreen',
  'MicroFinanceTransactionDetailsScreen',
  'LoanDetailsScreen',
  'SavingsDetailsScreen',
  'InvestmentDetailsScreen',
]);

const humanizeRemark = (value?: string) => {
  if (!value) return 'Transaction';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
};

const historyIcon = (type?: string, direction?: string) => {
  const normalizedType = String(type ?? '').toLowerCase();
  if (normalizedType === 'add_money') return 'add-circle-outline';
  if (normalizedType === 'transfer') return direction === 'debit' ? 'send-outline' : 'download-outline';
  if (normalizedType === 'request_money') return 'hand-right-outline';
  if (normalizedType === 'make_payment') return 'card-outline';
  if (normalizedType === 'bill_pay') return 'receipt-outline';
  if (normalizedType === 'bank_transfer') return 'swap-horizontal-outline';
  if (normalizedType === 'remittance') return 'globe-outline';
  if (normalizedType === 'airtime') return 'phone-portrait-outline';
  if (normalizedType === 'education_fee') return 'school-outline';
  if (normalizedType === 'donation') return 'heart-outline';
  if (normalizedType === 'gift_card') return 'gift-outline';
  if (normalizedType === 'mfs') return 'phone-portrait-outline';
  if (normalizedType === 'microfinance') return 'business-outline';
  if (normalizedType.startsWith('loan')) return 'cash-outline';
  if (normalizedType.startsWith('savings')) return 'wallet-outline';
  if (normalizedType.startsWith('investment')) return 'trending-up-outline';
  return 'wallet-outline';
};

const dedupeRows = (rows: HistoryTransaction[]) => {
  const seen = new Set<string>();
  return rows.filter((item) => {
    if (seen.has(item.reference)) return false;
    seen.add(item.reference);
    return true;
  });
};

export const buildTransactionRouteParams = (item: HistoryTransaction) => {
  if (item.detailScreen === 'TransactionDetailsScreen') {
    return {
      txReference: item.detailReference || item.reference || undefined,
      preferRemoteDetails: Boolean(item.detailReference || item.reference),
      transaction: {
        ...item.raw,
        reference: item.raw.reference ?? item.detailReference ?? item.reference ?? undefined,
        trx: item.raw.trx ?? item.detailReference ?? item.reference ?? undefined,
        currency: item.currency,
      },
      // Lets the details screen draw the same picture straight away.
      look: {
        logoUrl: item.logoUrl,
        counterparty: item.counterparty,
        icon: item.icon,
        title: item.title,
      },
    };
  }

  const reference = item.detailReference || item.reference;
  return {
    reference: reference || undefined,
    id: reference || undefined,
  };
};

export const mapHistoryTransaction = (row: Record<string, any>, index: number): HistoryTransaction => {
  const reference = String(row.reference ?? row.trx ?? row.id ?? `tx-${index}`).trim();
  const direction = String(row.direction ?? '').toLowerCase() === 'debit' ? 'debit' : 'credit';
  const amount = Math.abs(Number(row.amount ?? row.net_amount ?? 0));
  const currency = String(row.currency ?? row.balance_currency ?? 'USD').trim().toUpperCase() || 'USD';
  const createdAt = String(row.created_at ?? row.posted_at ?? '').trim();
  const title = String(row.title ?? humanizeRemark(row.type ?? 'transaction')).trim() || 'Transaction';
  const subtitle =
    String(
      row.subtitle ?? row.note ?? row.counterparty?.name ?? row.counterparty?.username ?? row.counterparty?.mobile ?? 'Wallet activity',
    ).trim() || 'Wallet activity';
  const status = String(row.status ?? '').trim();
  const note = String(row.note ?? '').trim();
  const rawDetailScreen = String(row.detail_screen ?? 'TransactionDetailsScreen').trim() || 'TransactionDetailsScreen';
  const detailScreen = knownDetailScreens.has(rawDetailScreen) ? rawDetailScreen : 'TransactionDetailsScreen';
  const detailReference = String(row.detail_reference ?? reference).trim() || reference;

  return {
    id: String(row.id ?? reference),
    reference,
    title,
    subtitle,
    note: note || undefined,
    createdAt: createdAt || undefined,
    amount,
    signedAmount: direction === 'debit' ? -amount : amount,
    currency,
    direction,
    icon: String(row.icon ?? historyIcon(row.type, row.direction)).trim() || historyIcon(row.type, row.direction),
    logoUrl: String(row.logo_url ?? row.metadata?.logo_url ?? '').trim() || undefined,
    counterparty: row.counterparty
      ? {
          type: String(row.counterparty.type ?? '').trim().toUpperCase() || undefined,
          name: String(row.counterparty.name ?? row.counterparty.username ?? '').trim() || undefined,
          avatarUrl: String(row.counterparty.avatar_url ?? '').trim() || undefined,
        }
      : undefined,
    status: status || undefined,
    detailScreen,
    detailReference,
    raw: {
      trx: reference || undefined,
      trx_type: direction === 'debit' ? '-' : '+',
      amount,
      charge: row.fee ?? 0,
      total_amount: row.amount ?? amount,
      final_amount: row.net_amount ?? amount,
      remark: row.type ?? 'transaction',
      details: subtitle,
      status: status || undefined,
      status_text: status || undefined,
      created_at: createdAt || undefined,
      created_at_diff: createdAt ? new Date(createdAt).toLocaleString() : undefined,
      note: note || undefined,
      reference: reference || undefined,
      currency,
      other_data: {
        title,
        subtitle,
        note: note || undefined,
        message: String(row.provider_reference ?? '').trim() || undefined,
      },
    },
  };
};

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
  const [searchFocused, setSearchFocused] = useState(false);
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
  }, [activeCurrency, searchTerm, selectedCategory, selectedDirection, selectedStatus, selectedOrder, selectedCurrency]);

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
    }),
    [page, presetType, selectedCategory, selectedDirection, selectedStatus, selectedOrder, selectedCurrency, searchTerm, activeCurrency],
  );

  const historyQuery = useQuery({
    queryKey: ['wallet-transactions-history', queryParams],
    queryFn: () => userService.getWalletTransactions(queryParams) as Promise<WalletHistoryResponse>,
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

  const summary = response?.summary ?? {};
  const displayCurrency = String(summary.display_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const categoryOptions =
    Array.isArray(response?.filters?.categories) && response?.filters?.categories.length
      ? response.filters.categories
      : defaultCategoryOptions;
  const statusOptions =
    Array.isArray(response?.filters?.statuses) && response?.filters?.statuses.length ? response.filters.statuses : defaultStatusOptions;
  const orderOptions =
    Array.isArray(response?.filters?.order) && response?.filters?.order.length ? response.filters.order : defaultOrderOptions;

  // Pending and failed items get their own card while nothing narrows the list.
  const needsAttention = useMemo(
    () => (selectedStatus === 'all' ? rows.filter((item) => statusTone(item.status) !== 'success').slice(0, 4) : []),
    [rows, selectedStatus],
  );
  const attentionReferences = useMemo(() => new Set(needsAttention.map((item) => item.reference)), [needsAttention]);

  const dayGroups = useMemo(() => {
    const groups: Array<{ title: string; items: HistoryTransaction[] }> = [];
    rows
      .filter((item) => !attentionReferences.has(item.reference))
      .forEach((item) => {
        const label = txDayLabel(parseTxDate(item.createdAt));
        const last = groups[groups.length - 1];
        if (last && last.title === label) last.items.push(item);
        else groups.push({ title: label, items: [item] });
      });
    return groups;
  }, [attentionReferences, rows]);

  const errorText = historyQuery.isError ? extractApiErrorMessage(historyQuery.error, 'Failed to load transaction history.') : null;
  const canLoadMore = Number(response?.pagination?.current_page ?? 1) < Number(response?.pagination?.last_page ?? 1);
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

  const openDetails = (item: HistoryTransaction) => navigation.navigate(item.detailScreen, buildTransactionRouteParams(item));

  const renderOptions = (options: HistoryFilterOption[], selected: string, onSelect: (value: string) => void) => (
    <View style={styles.optionWrap}>
      {options.map((item) => {
        const active = selected === item.value;
        return (
          <Pressable
            key={item.value}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => onSelect(item.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.optionText, active && styles.optionTextActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const title = preset.title ?? 'Transactions';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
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
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.headerTitle}>{title}</Text>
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

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} colors={[colors.primary]} />
        }
      >
        <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
          <AppIcon name="search" size={20} color={searchFocused ? colors.primary : colors.muted} weight="regular" />
          <TextInput
            style={styles.searchInput}
            value={searchInput}
            onChangeText={setSearchInput}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search name, note or reference"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchInput ? (
            <Pressable onPress={() => setSearchInput('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <AppIcon name="closeCircle" size={20} color={colors.muted} weight="fill" />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow} keyboardShouldPersistTaps="handled">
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
            <Pressable style={[styles.quick, styles.quickActive]} onPress={() => setSelectedCurrency('all')} accessibilityRole="button">
              <Text style={[styles.quickText, styles.quickTextActive]}>{selectedCurrency}</Text>
              <AppIcon name="close" size={12} color={colors.white} weight="bold" />
            </Pressable>
          ) : null}
        </ScrollView>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <View style={[styles.summaryIcon, styles.summaryIconIn]}>
              <AppIcon name="incoming" size={16} color={colors.success} weight="bold" />
            </View>
            <Text style={styles.summaryLabel}>Money in</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrencyAmount(Number(summary.total_in ?? 0), displayCurrency as any)}
            </Text>
          </View>
          <View style={styles.summaryCard}>
            <View style={styles.summaryIcon}>
              <AppIcon name="outgoing" size={16} color={colors.text} weight="bold" />
            </View>
            <Text style={styles.summaryLabel}>Money out</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrencyAmount(Number(summary.total_out ?? 0), displayCurrency as any)}
            </Text>
          </View>
        </View>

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

        {historyQuery.isLoading && !rows.length ? (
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

        {!historyQuery.isLoading && !rows.length && !errorText ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name={searchTerm ? 'search' : 'history'} size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{searchTerm || advancedCount || quickKey !== 'all' ? 'Nothing matches' : 'No transactions yet'}</Text>
            <Text style={styles.emptyBody}>
              {searchTerm || advancedCount || quickKey !== 'all'
                ? 'Try another search or clear the filters.'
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
            onPress={() => setPage((current) => current + 1)}
            disabled={historyQuery.isFetching}
            accessibilityRole="button"
          >
            {historyQuery.isFetching ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.loadMoreText}>Show more</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>

      <Modal visible={filterVisible} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setFilterVisible(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setFilterVisible(false)} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Filters</Text>
              <Pressable onPress={resetFilters} hitSlop={8} accessibilityRole="button">
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.sheetLabel}>Currency</Text>
              {renderOptions(
                CURRENCY_OPTIONS.map((code) => ({ value: code, label: code === 'all' ? 'All' : code })),
                selectedCurrency,
                setSelectedCurrency,
              )}
              {!presetType ? (
                <>
                  <Text style={styles.sheetLabel}>Type</Text>
                  {renderOptions(categoryOptions, selectedCategory, setSelectedCategory)}
                </>
              ) : null}
              <Text style={styles.sheetLabel}>Status</Text>
              {renderOptions(statusOptions, selectedStatus, setSelectedStatus)}
              <Text style={styles.sheetLabel}>Order</Text>
              {renderOptions(
                orderOptions.map((item) => ({
                  ...item,
                  label: item.value === 'latest' ? 'Newest first' : item.value === 'oldest' ? 'Oldest first' : item.label,
                })),
                selectedOrder,
                setSelectedOrder,
              )}
            </ScrollView>
            <Pressable style={styles.applyButton} onPress={() => setFilterVisible(false)} accessibilityRole="button">
              <Text style={styles.applyText}>Show results</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    headerSpacer: {
      width: 44,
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
    searchBox: {
      marginTop: spacing.xs,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    searchBoxFocused: {
      borderColor: colors.primary,
    },
    searchInput: {
      flex: 1,
      height: '100%',
      paddingVertical: 0,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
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
    summaryRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s + 2,
    },
    summaryCard: {
      flex: 1,
      padding: spacing.s + 6,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryIcon: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    summaryIconIn: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8',
    },
    summaryLabel: {
      marginTop: spacing.s,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summaryValue: {
      marginTop: 2,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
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
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      maxHeight: '82%',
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
    },
    sheetHead: {
      marginTop: spacing.m,
      marginBottom: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sheetTitle: {
      fontSize: 19,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    resetText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    sheetLabel: {
      marginTop: spacing.m,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    optionWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    option: {
      paddingHorizontal: spacing.m,
      height: 38,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.surfaceAlt,
    },
    optionActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    optionText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    optionTextActive: {
      color: colors.primary,
    },
    applyButton: {
      marginTop: spacing.l,
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    applyText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
