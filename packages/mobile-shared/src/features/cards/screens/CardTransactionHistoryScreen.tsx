import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { extractApiErrorMessage, extractCardApiErrorMessage } from '../../../lib/api/helpers';
import { cardsApi } from '../api';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { TransactionRow } from '../../transactions/components/TransactionRow';
import { parseTxDate, txDayLabel } from '../../transactions/txFormat';

type CardTransaction = {
  id: string;
  cardId: string;
  cardName: string;
  merchant: string;
  createdAt?: string;
  amount: number;
  currency: string;
  type: 'debit' | 'credit';
  icon: string;
  status?: string;
  note?: string;
  /** Why the card said no, when it did. */
  declineReason?: string;
};

const isDeclined = (status?: string) => /declin|fail|reject|error|revers/i.test(String(status ?? ''));

/** Plain words for the reasons a card payment is refused. */
function declineWords(reason?: string) {
  const text = String(reason ?? '').toLowerCase();
  if (!text) return 'The card did not approve this payment.';
  if (/insufficient|balance|fund/.test(text)) return 'Not enough money on the card.';
  if (/frozen|freeze|block|locked/.test(text)) return 'The card was frozen at the time.';
  if (/limit/.test(text)) return 'It went over a card limit.';
  if (/cvv|expir|invalid card|incorrect/.test(text)) return 'The card details entered were wrong.';
  if (/merchant|mcc|not allowed|restricted/.test(text)) return 'This kind of shop is not allowed on the card.';
  return String(reason)
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

type DirectionFilter = 'all' | 'debit' | 'credit';
type DateFilter = 'all' | 'this' | 'last';

const DIRECTION_FILTERS: Array<{ key: DirectionFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'debit', label: 'Spent' },
  { key: 'credit', label: 'Added' },
];

const DATE_FILTERS: Array<{ key: DateFilter; label: string }> = [
  { key: 'all', label: 'All time' },
  { key: 'this', label: 'This month' },
  { key: 'last', label: 'Last month' },
];

function getTransactionIcon(type: string, merchant: string) {
  const normalizedType = type.toLowerCase();
  const normalizedMerchant = merchant.toLowerCase();
  if (normalizedType.includes('top') || normalizedMerchant.includes('top up')) return 'add-circle-outline';
  if (normalizedType.includes('withdraw') || normalizedMerchant.includes('withdraw')) return 'download-outline';
  if (normalizedMerchant.includes('cafe') || normalizedMerchant.includes('restaurant')) return 'cafe-outline';
  if (
    normalizedMerchant.includes('transport') ||
    normalizedMerchant.includes('uber') ||
    normalizedMerchant.includes('metro')
  ) {
    return 'car-outline';
  }
  if (
    normalizedMerchant.includes('hotel') ||
    normalizedMerchant.includes('travel') ||
    normalizedMerchant.includes('booking')
  ) {
    return 'bed-outline';
  }
  return 'card-outline';
}

export function CardTransactionHistoryScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const routeCardId = String(route.params?.cardId ?? '').trim();
  const routeCardName = String(route.params?.cardName ?? '').trim();

  const [selectedCard, setSelectedCard] = useState(routeCardName || 'All cards');
  const [direction, setDirection] = useState<DirectionFilter>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSyncingProvider, setIsSyncingProvider] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const dateRange = useMemo(() => {
    const now = new Date();
    if (dateFilter === 'this') {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: from.toISOString(), to: to.toISOString() };
    }
    if (dateFilter === 'last') {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: from.toISOString(), to: to.toISOString() };
    }
    return { from: undefined, to: undefined };
  }, [dateFilter]);

  const loadTransactions = useCallback(
    async (nextPage = 1, append = false) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
        setErrorText(null);
      }
      try {
        const response = await cardsApi.getVirtualCardTransactions({
          card_id: routeCardId || undefined,
          page: nextPage,
          limit: 50,
          direction: direction === 'all' ? undefined : direction,
          from: dateRange.from,
          to: dateRange.to,
        });
        const rows = Array.isArray(response?.transactions) ? response.transactions : [];
        const mapped: CardTransaction[] = rows.map((row: any) => {
          const credit = String(row?.direction ?? '').toLowerCase() === 'credit';
          const merchant = String(
            row?.merchant ?? row?.note ?? row?.transaction_id ?? row?.provider_ref ?? 'Card activity',
          );
          return {
            id: String(row?.transaction_id ?? row?.id ?? row?.provider_ref ?? Math.random().toString(36)),
            cardId: String(row?.card_id ?? row?.card?.card_id ?? row?.card?.id ?? ''),
            cardName: String(row?.card?.name ?? row?.card_name ?? routeCardName ?? 'Virtual card') || 'Virtual card',
            merchant,
            createdAt: String(row?.created_at ?? row?.occurred_at ?? '').trim() || undefined,
            amount: Math.abs(Number(row?.amount ?? 0)),
            currency: String(row?.currency ?? 'USD').toUpperCase(),
            type: credit ? 'credit' : 'debit',
            icon: getTransactionIcon(String(row?.type ?? 'transaction'), merchant),
            status: row?.status ? String(row.status) : undefined,
            note: row?.note ? String(row.note) : undefined,
            declineReason:
              String(
                row?.decline_reason ?? row?.failure_reason ?? row?.reason ?? row?.meta?.decline_reason ?? '',
              ).trim() || undefined,
          };
        });
        const pagination = response?.pagination ?? {};
        setPage(Number(pagination?.page ?? nextPage ?? 1));
        setTotalPages(Math.max(1, Number(pagination?.total_pages ?? 1)));
        setTransactions((previous) => {
          if (!append) return mapped;
          const seen = new Set<string>();
          return [...previous, ...mapped].filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          });
        });
      } catch (error) {
        setErrorText(extractCardApiErrorMessage(error, 'transactions'));
        if (!append) {
          setTransactions([]);
          setPage(1);
          setTotalPages(1);
        }
      } finally {
        if (append) setIsLoadingMore(false);
        else setIsLoading(false);
      }
    },
    [dateRange.from, dateRange.to, direction, routeCardId, routeCardName],
  );

  useFocusEffect(
    useCallback(() => {
      void loadTransactions(1, false);
    }, [loadTransactions]),
  );

  const cardNames = useMemo(() => {
    const names = Array.from(new Set(transactions.map((item) => item.cardName).filter(Boolean)));
    return ['All cards', ...names];
  }, [transactions]);

  const selectedCardId = useMemo(() => {
    if (selectedCard === 'All cards') return routeCardId || undefined;
    const match = transactions.find((item) => item.cardName === selectedCard);
    return match?.cardId || routeCardId || undefined;
  }, [routeCardId, selectedCard, transactions]);

  const filteredTransactions = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    return transactions.filter((item) => {
      if (selectedCard !== 'All cards' && item.cardName !== selectedCard) return false;
      if (direction !== 'all' && item.type !== direction) return false;
      if (term) {
        const haystack = `${item.id} ${item.cardName} ${item.merchant} ${item.note ?? ''}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [direction, searchText, selectedCard, transactions]);

  const currency = filteredTransactions[0]?.currency ?? transactions[0]?.currency ?? 'USD';
  const totals = useMemo(() => {
    const added = filteredTransactions
      .filter((item) => item.type === 'credit')
      .reduce((sum, item) => sum + item.amount, 0);
    const spent = filteredTransactions
      .filter((item) => item.type === 'debit')
      .reduce((sum, item) => sum + item.amount, 0);
    return { added, spent };
  }, [filteredTransactions]);

  const dayGroups = useMemo(() => {
    const groups: Array<{ title: string; items: CardTransaction[] }> = [];
    filteredTransactions.forEach((item) => {
      const label = txDayLabel(parseTxDate(item.createdAt));
      const last = groups[groups.length - 1];
      if (last && last.title === label) last.items.push(item);
      else groups.push({ title: label, items: [item] });
    });
    return groups;
  }, [filteredTransactions]);

  const handleDownloadStatement = useCallback(async () => {
    setIsDownloading(true);
    try {
      const response = await cardsApi.exportVirtualCardTransactions({
        card_id: selectedCardId || undefined,
        direction: direction === 'all' ? undefined : direction,
        search: searchText.trim() || undefined,
        from: dateRange.from,
        to: dateRange.to,
        sort: 'desc',
        format: 'csv',
      });

      const base64 = String(response?.content_base64 ?? '').trim();
      if (!base64) throw new Error('Statement content is empty.');

      const rawFilename = String(response?.filename ?? `virtual-card-transactions-${Date.now()}.csv`);
      const safeFilename = rawFilename.replace(/[^a-z0-9._-]/gi, '_').toLowerCase();
      const cacheDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
      if (!cacheDir) throw new Error('No writable cache directory available.');
      const fileUri = `${cacheDir}${safeFilename}`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: (FileSystem as any).EncodingType?.Base64 ?? ('base64' as any),
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: String(response?.mime_type ?? 'text/csv'),
          dialogTitle: 'Card statement',
          UTI: '.csv',
        });
        return;
      }
      Alert.alert('Statement ready', `Saved at:\n${fileUri}`);
    } catch (error) {
      Alert.alert('Download failed', extractApiErrorMessage(error, 'Unable to export statement.'));
    } finally {
      setIsDownloading(false);
    }
  }, [dateRange.from, dateRange.to, direction, searchText, selectedCardId]);

  // Asks the card provider for anything newer before reloading the list.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (selectedCardId) {
        setIsSyncingProvider(true);
        await cardsApi.refreshVirtualCard(selectedCardId, { sync_transactions: true });
      }
    } catch (error) {
      Alert.alert('Sync failed', extractCardApiErrorMessage(error, 'sync'));
    } finally {
      setIsSyncingProvider(false);
      await loadTransactions(1, false);
      setRefreshing(false);
    }
  }, [loadTransactions, selectedCardId]);

  const filtered =
    direction !== 'all' ||
    dateFilter !== 'all' ||
    Boolean(searchText.trim()) ||
    selectedCard !== (routeCardName || 'All cards');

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
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Card activity</Text>
          {routeCardName ? (
            <Text style={styles.headerSub} numberOfLines={1}>
              {routeCardName}
            </Text>
          ) : null}
        </View>
        <Pressable
          style={styles.headerButton}
          onPress={() => void handleDownloadStatement()}
          disabled={isDownloading}
          accessibilityRole="button"
          accessibilityLabel="Download statement"
          hitSlop={6}
        >
          {isDownloading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon name="download" size={20} color={colors.text} weight="regular" />
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={200}
        onScroll={(event) => {
          const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
          if (
            layoutMeasurement.height + contentOffset.y >= contentSize.height - 480 &&
            page < totalPages &&
            !isLoadingMore &&
            !isLoading
          ) {
            void loadTransactions(page + 1, true);
          }
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={[styles.searchBox, searchFocused && styles.searchBoxFocused]}>
          <AppIcon name="search" size={20} color={searchFocused ? colors.primary : colors.muted} weight="regular" />
          <TextInput
            style={styles.searchInput}
            value={searchText}
            onChangeText={setSearchText}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search merchant or ID"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchText ? (
            <Pressable
              onPress={() => setSearchText('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <AppIcon name="closeCircle" size={20} color={colors.muted} weight="fill" />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          keyboardShouldPersistTaps="handled"
        >
          {DIRECTION_FILTERS.map((item) => {
            const active = direction === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDirection(item.key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
          <View style={styles.chipDivider} />
          {DATE_FILTERS.map((item) => {
            const active = dateFilter === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDateFilter(item.key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!routeCardId && cardNames.length > 2 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {cardNames.map((name) => {
              const active = selectedCard === name;
              return (
                <Pressable
                  key={name}
                  style={[styles.chip, active && styles.chipSoftActive]}
                  onPress={() => setSelectedCard(name)}
                >
                  <AppIcon name="card" size={13} color={active ? colors.primary : colors.muted} />
                  <Text style={[styles.chipText, active && { color: colors.primary }]}>{name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <View style={styles.summaryIcon}>
              <AppIcon name="outgoing" size={16} color={colors.text} weight="bold" />
            </View>
            <Text style={styles.summaryLabel}>Spent</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrencyAmount(totals.spent, currency as any)}
            </Text>
          </View>
          <View style={styles.summaryCard}>
            <View style={[styles.summaryIcon, styles.summaryIconIn]}>
              <AppIcon name="incoming" size={16} color={colors.success} weight="bold" />
            </View>
            <Text style={styles.summaryLabel}>Added</Text>
            <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrencyAmount(totals.added, currency as any)}
            </Text>
          </View>
        </View>

        {isSyncingProvider ? <Text style={styles.syncNote}>Checking the card provider for new activity…</Text> : null}

        {errorText ? (
          <Pressable style={styles.errorBanner} onPress={() => void loadTransactions()} accessibilityRole="button">
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{errorText}</Text>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}

        {isLoading && !transactions.length ? (
          <View style={styles.listCard}>
            {[0, 1, 2].map((item) => (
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

        {!isLoading && !filteredTransactions.length && !errorText ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name={filtered ? 'search' : 'card'} size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{filtered ? 'Nothing matches' : 'No card activity yet'}</Text>
            <Text style={styles.emptyBody}>
              {filtered ? 'Try another search or filter.' : 'Payments and top-ups on your card will show up here.'}
            </Text>
          </View>
        ) : null}

        {dayGroups.map((group) => (
          <View key={group.title}>
            <Text style={styles.groupTitle}>{group.title}</Text>
            <View style={styles.listCard}>
              {group.items.map((item, index) => (
                <View key={item.id}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <TransactionRow
                    timeStyle="clock"
                    tx={{
                      id: item.id,
                      title: item.merchant,
                      subtitle: item.note && item.note !== item.merchant ? item.note : item.cardName,
                      createdAt: item.createdAt,
                      amount: item.amount,
                      currency: item.currency,
                      direction: item.type,
                      status: item.status,
                      icon: item.icon,
                    }}
                    onPress={() =>
                      navigation.navigate('VirtualCardTransactionDetailsScreen', {
                        transactionId: item.id,
                        cardId: item.cardId || selectedCardId,
                        transaction: {
                          ...item,
                          time: item.createdAt,
                          amount: item.type === 'credit' ? item.amount : -item.amount,
                        },
                      })
                    }
                  />
                  {item.type === 'debit' && isDeclined(item.status) ? (
                    <View style={styles.declined}>
                      <AppIcon name="alertCircle" size={14} color={colors.danger} weight="fill" />
                      <Text style={styles.declinedText} numberOfLines={2}>
                        {declineWords(item.declineReason)}
                      </Text>
                      {!item.declineReason || /insufficient|balance|fund/i.test(item.declineReason) ? (
                        item.cardId || selectedCardId ? (
                          <Pressable
                            style={({ pressed }) => [styles.topUp, pressed && { opacity: 0.8 }]}
                            onPress={() =>
                              navigation.navigate('SingleCardsScreen', {
                                cardId: item.cardId || selectedCardId,
                                action: 'fund',
                              })
                            }
                            accessibilityRole="button"
                          >
                            <Text style={styles.topUpText}>Top up card</Text>
                          </Pressable>
                        ) : null
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        ))}

        {page < totalPages ? (
          <Pressable
            style={styles.loadMore}
            onPress={() => void loadTransactions(page + 1, true)}
            disabled={isLoadingMore}
            accessibilityRole="button"
          >
            {isLoadingMore ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={styles.loadMoreText}>Show more</Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    declined: {
      marginBottom: spacing.s + 2,
      marginLeft: 44 + spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 2,
      paddingVertical: 7,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    declinedText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    topUp: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    topUpText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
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
    headerTitleWrap: {
      flex: 1,
      alignItems: 'center',
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    headerSub: {
      marginTop: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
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
    chipRow: {
      marginTop: spacing.s + 4,
      alignItems: 'center',
      gap: spacing.s,
      paddingRight: spacing.m,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.m,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipSoftActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chipTextActive: {
      color: colors.white,
    },
    chipDivider: {
      width: 1,
      height: 20,
      backgroundColor: colors.border,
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
    syncNote: {
      marginTop: spacing.s + 4,
      textAlign: 'center',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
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
    groupTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    listCard: {
      marginTop: spacing.xs,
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
