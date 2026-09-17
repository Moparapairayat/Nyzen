import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, formatSignedAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import type { TransactionItem } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';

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

type HistoryTransaction = {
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
  status?: string;
  detailScreen: string;
  detailReference: string;
  raw: TransactionItem & { currency?: string };
};

const defaultCategoryOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'payments', label: 'Payments' },
  { value: 'banking', label: 'Banking' },
  { value: 'growth', label: 'Growth' },
];

const defaultDirectionOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'credit', label: 'Money In' },
  { value: 'debit', label: 'Money Out' },
];

const defaultStatusOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
];

const defaultOrderOptions: HistoryFilterOption[] = [
  { value: 'latest', label: 'Latest' },
  { value: 'oldest', label: 'Oldest' },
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
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatStatusLabel = (value?: string) => {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  return normalized
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const parseTimestamp = (value?: string) => {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const getGroupLabel = (value?: string) => {
  if (!value) return 'Recent';
  const parsed = parseTimestamp(value);
  if (!parsed) return 'Recent';

  const date = new Date(parsed);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86400000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const formatMetaTime = (value?: string) => {
  const parsed = parseTimestamp(value);
  if (!parsed) return 'Recent';
  return new Date(parsed).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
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

const resolveStatusTone = (status?: string) => {
  if (!status) return 'success';
  const value = status.toLowerCase();
  if (value.includes('pending') || value.includes('processing') || value.includes('review') || value.includes('hold')) {
    return 'warning';
  }
  if (value.includes('fail') || value.includes('reject') || value.includes('cancel') || value.includes('error')) {
    return 'danger';
  }
  return 'success';
};

const shortenReference = (value?: string) => {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return text.length > 14 ? `${text.slice(0, 14)}...` : text;
};

const dedupeRows = (rows: HistoryTransaction[]) => {
  const seen = new Set<string>();
  return rows.filter((item) => {
    if (seen.has(item.reference)) return false;
    seen.add(item.reference);
    return true;
  });
};

const buildTransactionRouteParams = (item: HistoryTransaction) => {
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
    };
  }

  const reference = item.detailReference || item.reference;
  return {
    reference: reference || undefined,
    id: reference || undefined,
  };
};

const mapHistoryTransaction = (row: Record<string, any>, index: number): HistoryTransaction => {
  const reference = String(row.reference ?? row.trx ?? row.id ?? `tx-${index}`).trim();
  const direction = String(row.direction ?? '').toLowerCase() === 'debit' ? 'debit' : 'credit';
  const amount = Math.abs(Number(row.amount ?? row.net_amount ?? 0));
  const currency = String(row.currency ?? row.balance_currency ?? 'USD').trim().toUpperCase() || 'USD';
  const createdAt = String(row.created_at ?? row.posted_at ?? '').trim();
  const title = String(row.title ?? humanizeRemark(row.type ?? 'transaction')).trim() || 'Transaction';
  const subtitle =
    String(
      row.subtitle ??
        row.note ??
        row.counterparty?.name ??
        row.counterparty?.username ??
        row.counterparty?.mobile ??
        'Wallet activity',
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

export function TransactionHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const [filterVisible, setFilterVisible] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDirection, setSelectedDirection] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState('latest');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<HistoryTransaction[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
    setRows([]);
  }, [activeCurrency, searchTerm, selectedCategory, selectedDirection, selectedStatus, selectedOrder]);

  const queryParams = useMemo(
    () => ({
      page,
      limit: 50,
      category: selectedCategory,
      direction: selectedDirection,
      status: selectedStatus,
      order: selectedOrder,
      search: searchTerm || undefined,
      display_currency: activeCurrency,
    }),
    [page, selectedCategory, selectedDirection, selectedStatus, selectedOrder, searchTerm, activeCurrency],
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
  const categoryOptions = useMemo(() => {
    const source = Array.isArray(response?.filters?.categories) && response?.filters?.categories.length
      ? response.filters.categories
      : defaultCategoryOptions;

    return source.filter((item) => String(item?.value ?? '').trim().toLowerCase() !== 'crypto');
  }, [response?.filters?.categories]);
  const directionOptions = Array.isArray(response?.filters?.directions) && response?.filters?.directions.length
    ? response.filters.directions
    : defaultDirectionOptions;
  const statusOptions = Array.isArray(response?.filters?.statuses) && response?.filters?.statuses.length
    ? response.filters.statuses
    : defaultStatusOptions;
  const orderOptions = Array.isArray(response?.filters?.order) && response?.filters?.order.length
    ? response.filters.order
    : defaultOrderOptions;

  const needsAttention = useMemo(
    () => rows.filter((item) => {
      const tone = resolveStatusTone(item.status);
      return tone === 'warning' || tone === 'danger';
    }).slice(0, 4),
    [rows],
  );

  const attentionReferences = useMemo(
    () => new Set(needsAttention.map((item) => item.reference)),
    [needsAttention],
  );

  const recentActivityRows = useMemo(
    () => rows.filter((item) => !attentionReferences.has(item.reference)),
    [rows, attentionReferences],
  );

  const transactionGroups = useMemo(() => {
    if (!recentActivityRows.length) return [];
    const grouped: Record<string, HistoryTransaction[]> = {};
    recentActivityRows.forEach((item) => {
      const label = getGroupLabel(item.createdAt);
      if (!grouped[label]) grouped[label] = [];
      grouped[label].push(item);
    });
    return Object.entries(grouped).map(([title, items]) => ({ title, items }));
  }, [recentActivityRows]);

  const errorText = historyQuery.isError
    ? extractApiErrorMessage(historyQuery.error, 'Failed to load transaction history.')
    : null;

  const canLoadMore =
    Number(response?.pagination?.current_page ?? 1) < Number(response?.pagination?.last_page ?? 1);

  const handleCopyId = async (value?: string) => {
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      setCopiedId(value);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setCopiedId(null);
    }
  };

  const resetFilters = () => {
    setSelectedCategory('all');
    setSelectedDirection('all');
    setSelectedStatus('all');
    setSelectedOrder('latest');
    setSearchInput('');
    setSearchTerm('');
  };

  const renderTransactionRow = (item: HistoryTransaction) => {
    const tone = resolveStatusTone(item.status);
    const statusLabel = formatStatusLabel(item.status);
    return (
      <Pressable
        key={`${item.reference}-${item.id}`}
        style={styles.rowCard}
        onPress={() => navigation.navigate(item.detailScreen, buildTransactionRouteParams(item))}
      >
        <View style={styles.rowHeader}>
          <View style={styles.iconBubble}>
            <Ionicons name={item.icon as any} size={18} color={colors.primary} />
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle}>{item.title}</Text>
            <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
            <View style={styles.metaRow}>
              <View style={styles.metaPill}>
                <Ionicons name="time-outline" size={12} color={colors.body} />
                <Text style={styles.metaText}>{formatMetaTime(item.createdAt)}</Text>
              </View>
              <Pressable style={styles.metaPill} onPress={() => handleCopyId(item.reference)}>
                <Ionicons
                  name={copiedId === item.reference ? 'checkmark' : 'copy-outline'}
                  size={12}
                  color={copiedId === item.reference ? colors.success : colors.body}
                />
                <Text style={styles.metaText}>{copiedId === item.reference ? 'Copied' : shortenReference(item.reference)}</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.rowAmount}>
            <Text style={[styles.amount, item.direction === 'credit' ? styles.amountPositive : styles.amountNegative]}>
              {formatSignedAmount(item.signedAmount, item.currency as any)}
            </Text>
            {statusLabel ? (
              <View style={[styles.statusBadge, styles[`status${tone}`]]}>
                <Text style={[styles.statusText, styles[`statusText${tone}`]]}>{statusLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Transaction History"
        right={
          <Pressable style={styles.iconButton} onPress={() => setFilterVisible(true)}>
            <Ionicons name="filter-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>History Overview</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(Number(summary.total_volume ?? 0), displayCurrency as any)}
              </Text>
              <Text style={styles.heroSubtitle}>
                {Number(summary.total_count ?? rows.length)} transactions | {Number(summary.pending_count ?? 0)} pending
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <Ionicons name="wallet-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>{displayCurrency}</Text>
            </View>
          </View>
          <View style={styles.heroStatsRow}>
            <SummaryStat
              label="Total In"
              value={formatCurrencyAmount(Number(summary.total_in ?? 0), displayCurrency as any)}
              tone="success"
              styles={styles}
            />
            <SummaryStat
              label="Total Out"
              value={formatCurrencyAmount(Number(summary.total_out ?? 0), displayCurrency as any)}
              tone="danger"
              styles={styles}
            />
            <SummaryStat
              label="Net Flow"
              value={formatSignedAmount(Number(summary.net_flow ?? 0), displayCurrency as any)}
              tone={Number(summary.net_flow ?? 0) >= 0 ? 'success' : 'danger'}
              styles={styles}
            />
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Search & Filters</Text>
          <Input label="Search" placeholder="Reference, note or recipient" value={searchInput} onChangeText={setSearchInput} />
          <View style={styles.filterRow}>
            {categoryOptions.map((item) => (
              <Chip
                key={item.value}
                label={item.count !== undefined ? `${item.label} (${item.count})` : item.label}
                selected={selectedCategory === item.value}
                onPress={() => setSelectedCategory(item.value)}
              />
            ))}
          </View>
          <View style={styles.filterRow}>
            {directionOptions.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                selected={selectedDirection === item.value}
                onPress={() => setSelectedDirection(item.value)}
              />
            ))}
          </View>
        </Card>

        {needsAttention.length ? (
          <Card>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Needs Attention</Text>
              <Text style={styles.groupMeta}>{needsAttention.length} flagged</Text>
            </View>
            {needsAttention.map(renderTransactionRow)}
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <Pressable onPress={() => historyQuery.refetch()}>
              <Text style={styles.link}>Refresh</Text>
            </Pressable>
          </View>

          {historyQuery.isLoading && !rows.length ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>Loading transactions...</Text>
            </View>
          ) : null}

          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          {!historyQuery.isLoading && !rows.length ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="swap-horizontal-outline" size={26} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No transactions found</Text>
              <Text style={styles.emptySubtitle}>
                Activity will appear here once a real transaction is posted to your wallet.
              </Text>
            </View>
          ) : null}

          {!historyQuery.isLoading && rows.length > 0 && !transactionGroups.length ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="checkmark-done-outline" size={24} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No additional activity</Text>
              <Text style={styles.emptySubtitle}>
                Items that need attention are shown separately above.
              </Text>
            </View>
          ) : null}

          {transactionGroups.map((group) => (
            <View key={group.title} style={styles.groupBlock}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <Text style={styles.groupMeta}>{group.items.length} entries</Text>
              </View>
              {group.items.map(renderTransactionRow)}
            </View>
          ))}

          {canLoadMore ? (
            <View style={styles.loadMoreRow}>
              <Button
                label={historyQuery.isFetching ? 'Loading...' : 'Load More'}
                variant="secondary"
                disabled={historyQuery.isFetching}
                onPress={() => setPage((current) => current + 1)}
              />
            </View>
          ) : null}
        </Card>
      </ScrollView>

      <Modal transparent visible={filterVisible} animationType="slide" onRequestClose={() => setFilterVisible(false)}>
        <Pressable style={styles.overlay} onPress={() => setFilterVisible(false)}>
          <Pressable style={styles.sheet}>
            <Text style={styles.sheetTitle}>Advanced Filters</Text>

            <Text style={styles.sectionTitle}>Category</Text>
            <View style={styles.filterRow}>
              {categoryOptions.map((item) => (
                <Chip
                  key={item.value}
                  label={item.label}
                  selected={selectedCategory === item.value}
                  onPress={() => setSelectedCategory(item.value)}
                />
              ))}
            </View>

            <Text style={styles.sectionTitle}>Status</Text>
            <View style={styles.filterRow}>
              {statusOptions.map((item) => (
                <Chip
                  key={item.value}
                  label={item.label}
                  selected={selectedStatus === item.value}
                  onPress={() => setSelectedStatus(item.value)}
                />
              ))}
            </View>

            <Text style={styles.sectionTitle}>Direction</Text>
            <View style={styles.filterRow}>
              {directionOptions.map((item) => (
                <Chip
                  key={item.value}
                  label={item.label}
                  selected={selectedDirection === item.value}
                  onPress={() => setSelectedDirection(item.value)}
                />
              ))}
            </View>

            <Text style={styles.sectionTitle}>Order</Text>
            <View style={styles.filterRow}>
              {orderOptions.map((item) => (
                <Chip
                  key={item.value}
                  label={item.label}
                  selected={selectedOrder === item.value}
                  onPress={() => setSelectedOrder(item.value)}
                />
              ))}
            </View>

            <View style={styles.sheetActions}>
              <Button label="Reset" variant="secondary" onPress={resetFilters} />
              <Button label="Apply" onPress={() => setFilterVisible(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function SummaryStat({
  label,
  value,
  tone,
  styles,
}: {
  label: string;
  value: string;
  tone: 'success' | 'danger';
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, tone === 'success' ? styles.statValuePositive : styles.statValueNegative]}>{value}</Text>
    </View>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  isDark: boolean,
) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    heroBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroStatsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    statCard: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    statLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.85)',
    },
    statValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
    },
    statValuePositive: {
      color: colors.white,
    },
    statValueNegative: {
      color: colors.white,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    link: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    groupBlock: {
      marginBottom: spacing.m,
    },
    groupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    groupTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    groupMeta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    rowCard: {
      borderRadius: radius.l,
      padding: spacing.m,
      marginBottom: spacing.s,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    rowHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    iconBubble: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowBody: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    rowSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    metaRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: isDark ? '#1B241E' : colors.surfaceAlt,
    },
    metaText: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
    },
    rowAmount: {
      alignItems: 'flex-end',
      gap: 6,
      minWidth: 92,
      maxWidth: 128,
      flexShrink: 0,
    },
    amount: {
      fontFamily: fonts.bold,
      fontSize: 13,
      textAlign: 'right',
      color: colors.text,
    },
    amountPositive: {
      color: colors.success,
    },
    amountNegative: {
      color: colors.danger,
    },
    statusBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      maxWidth: 120,
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      textAlign: 'center',
    },
    statussuccess: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.22)' : 'rgba(16,185,129,0.12)',
    },
    statuswarning: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.2)' : 'rgba(251,191,36,0.15)',
    },
    statusdanger: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.2)' : 'rgba(239,68,68,0.12)',
    },
    statusTextsuccess: {
      color: colors.success,
    },
    statusTextwarning: {
      color: colors.warning,
    },
    statusTextdanger: {
      color: colors.danger,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: spacing.l,
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : colors.primarySoft,
      marginBottom: spacing.s,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    emptySubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    loadMoreRow: {
      marginTop: spacing.s,
    },
    overlay: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.4)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.surface,
      padding: spacing.m,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
    },
    sheetTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
      marginBottom: spacing.m,
    },
    sheetActions: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
  });
