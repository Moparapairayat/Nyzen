import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Chip, Input, ListItem, StatCard, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage, extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, formatSignedAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type CardTransaction = {
  id: string;
  cardId: string;
  cardName: string;
  merchant: string;
  time: string;
  amount: number;
  type: 'debit' | 'credit';
  icon: string;
  status?: string;
  note?: string;
};

const statusFilters = ['All', 'Debit', 'Credit'];
const dateFilters = ['All Time', 'This Month', 'Last Month'];

function getTransactionIcon(type: string, merchant: string) {
  const normalizedType = type.toLowerCase();
  const normalizedMerchant = merchant.toLowerCase();
  if (normalizedType.includes('topup') || normalizedMerchant.includes('top up')) return 'add-circle-outline';
  if (normalizedMerchant.includes('cafe') || normalizedMerchant.includes('restaurant')) return 'cafe-outline';
  if (normalizedMerchant.includes('transport') || normalizedMerchant.includes('metro')) return 'train-outline';
  if (normalizedMerchant.includes('hotel') || normalizedMerchant.includes('travel')) return 'bed-outline';
  return 'card-outline';
}

function formatTimestamp(value: unknown) {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function CardTransactionHistoryScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const routeCardId = String(route.params?.cardId ?? '').trim();
  const routeCardName = String(route.params?.cardName ?? '').trim();

  const [selectedCard, setSelectedCard] = useState(routeCardName || 'All Cards');
  const [selectedStatus, setSelectedStatus] = useState(statusFilters[0]);
  const [selectedDate, setSelectedDate] = useState(dateFilters[0]);
  const [searchText, setSearchText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSyncingProvider, setIsSyncingProvider] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const dateRange = useMemo(() => {
    const now = new Date();
    if (selectedDate === 'This Month') {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { from: from.toISOString(), to: to.toISOString() };
    }
    if (selectedDate === 'Last Month') {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: from.toISOString(), to: to.toISOString() };
    }
    return { from: undefined, to: undefined };
  }, [selectedDate]);

  const loadTransactions = useCallback(async (nextPage = 1, append = false) => {
    if (append) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
      setErrorText(null);
    }
    try {
      const response = await userService.getVirtualCardTransactions({
        card_id: routeCardId || undefined,
        page: nextPage,
        limit: 50,
        direction:
          selectedStatus === 'Debit'
            ? 'debit'
            : selectedStatus === 'Credit'
              ? 'credit'
              : undefined,
        from: dateRange.from,
        to: dateRange.to,
      });
      const rows = Array.isArray(response?.transactions) ? response.transactions : [];
      const mapped: CardTransaction[] = rows.map((row: any) => {
        const direction = String(row?.direction ?? '').toLowerCase();
        const baseAmount = Number(row?.amount ?? 0);
        const amount = direction === 'credit' ? Math.abs(baseAmount) : -Math.abs(baseAmount);
        const type = amount >= 0 ? 'credit' : 'debit';
        const cardName = String(
          row?.card?.name ?? row?.card_name ?? row?.card_id ?? routeCardName ?? 'Virtual Card',
        );
        const merchant = String(
          row?.merchant ?? row?.note ?? row?.transaction_id ?? row?.provider_ref ?? 'Card activity',
        );
        const typeText = String(row?.type ?? 'transaction');
        return {
          id: String(row?.transaction_id ?? row?.id ?? row?.provider_ref ?? Math.random().toString(36)),
          cardId: String(row?.card_id ?? row?.card?.card_id ?? row?.card?.id ?? ''),
          cardName,
          merchant,
          time: formatTimestamp(row?.created_at ?? row?.created_at_diff),
          amount,
          type,
          icon: getTransactionIcon(typeText, merchant),
          status: row?.status ? String(row.status) : undefined,
          note: row?.note ? String(row.note) : undefined,
        };
      });
      const pagination = response?.pagination ?? {};
      const responsePage = Number(pagination?.page ?? nextPage ?? 1);
      const responseTotalPages = Math.max(1, Number(pagination?.total_pages ?? 1));

      setPage(responsePage);
      setTotalPages(responseTotalPages);
      setTransactions((prev) => {
        if (!append) return mapped;
        const merged = [...prev, ...mapped];
        const seen = new Set<string>();
        return merged.filter((item) => {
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
      if (append) {
        setIsLoadingMore(false);
      } else {
        setIsLoading(false);
      }
    }
  }, [dateRange.from, dateRange.to, routeCardId, routeCardName, selectedStatus]);

  useFocusEffect(
    useCallback(() => {
      void loadTransactions(1, false);
    }, [loadTransactions]),
  );

  const cardNames = useMemo(() => {
    const names = Array.from(new Set(transactions.map((item) => item.cardName).filter(Boolean)));
    return ['All Cards', ...names];
  }, [transactions]);

  const selectedCardId = useMemo(() => {
    if (selectedCard === 'All Cards') return routeCardId || undefined;
    const match = transactions.find((item) => item.cardName === selectedCard);
    return match?.cardId || routeCardId || undefined;
  }, [routeCardId, selectedCard, transactions]);

  const filteredTransactions = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    return transactions.filter((item) => {
      if (selectedCard !== 'All Cards' && item.cardName !== selectedCard) return false;
      if (selectedStatus === 'Debit' && item.type !== 'debit') return false;
      if (selectedStatus === 'Credit' && item.type !== 'credit') return false;
      if (term) {
        const haystack = `${item.id} ${item.cardName} ${item.merchant} ${item.time}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [searchText, selectedCard, selectedStatus, transactions]);

  const totals = useMemo(() => {
    const credit = filteredTransactions
      .filter((item) => item.amount > 0)
      .reduce((sum, item) => sum + item.amount, 0);
    const debit = filteredTransactions
      .filter((item) => item.amount < 0)
      .reduce((sum, item) => sum + Math.abs(item.amount), 0);
    return { credit, debit };
  }, [filteredTransactions]);

  const handleDownloadStatement = useCallback(async () => {
    setIsDownloading(true);
    try {
      const response = await userService.exportVirtualCardTransactions({
        card_id: selectedCardId || undefined,
        direction:
          selectedStatus === 'Debit'
            ? 'debit'
            : selectedStatus === 'Credit'
              ? 'credit'
              : undefined,
        search: searchText.trim() || undefined,
        from: dateRange.from,
        to: dateRange.to,
        sort: 'desc',
        format: 'csv',
      });

      const base64 = String(response?.content_base64 ?? '').trim();
      if (!base64) {
        throw new Error('Statement content is empty.');
      }

      const rawFilename = String(response?.filename ?? `virtual-card-transactions-${Date.now()}.csv`);
      const safeFilename = rawFilename.replace(/[^a-z0-9._-]/gi, '_').toLowerCase();
      const cacheDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
      if (!cacheDir) throw new Error('No writable cache directory available.');
      const fileUri = `${cacheDir}${safeFilename}`;
      await FileSystem.writeAsStringAsync(fileUri, base64, {
        encoding: (FileSystem as any).EncodingType?.Base64 ?? ('base64' as any),
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: String(response?.mime_type ?? 'text/csv'),
          dialogTitle: 'Virtual card statement',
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
  }, [dateRange.from, dateRange.to, searchText, selectedCardId, selectedStatus]);

  const handleProviderSync = useCallback(async () => {
    if (!selectedCardId || isSyncingProvider) {
      return;
    }

    setIsSyncingProvider(true);
    try {
      await userService.refreshVirtualCard(selectedCardId, { sync_transactions: true });
      await loadTransactions(1, false);
    } catch (error) {
      Alert.alert('Sync failed', extractCardApiErrorMessage(error, 'sync'));
    } finally {
      setIsSyncingProvider(false);
    }
  }, [isSyncingProvider, loadTransactions, selectedCardId]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Card Transactions" subtitle="Track card spending" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {errorText ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{errorText}</Text>
            <Button label="Retry" variant="secondary" onPress={() => void loadTransactions()} />
          </Card>
        ) : null}

        <Card style={styles.summaryCard}>
          <View style={styles.summaryHeader}>
            <View>
              <Text style={styles.summaryTitle}>Total Spent</Text>
              <Text style={styles.summaryValue}>{formatCurrencyAmount(totals.debit, activeCurrency)}</Text>
              <Text style={styles.summarySubtitle}>
                {isLoading ? 'Syncing...' : `${filteredTransactions.length} transactions`}
              </Text>
            </View>
            <View style={styles.summaryIcon}>
              <Ionicons name="card-outline" size={18} color={colors.primary} />
            </View>
          </View>
          <View style={styles.statsRow}>
            <StatCard label="Credits" value={formatCurrencyAmount(totals.credit, activeCurrency)} />
            <StatCard label="Debits" value={formatCurrencyAmount(totals.debit, activeCurrency)} />
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Search</Text>
          <Input
            label="Merchant or ID"
            placeholder="Search by merchant or transaction ID"
            value={searchText}
            onChangeText={setSearchText}
          />
          <Text style={styles.sectionLabel}>Card</Text>
          <View style={styles.chipRow}>
            {cardNames.map((item) => (
              <Chip key={item} label={item} selected={selectedCard === item} onPress={() => setSelectedCard(item)} />
            ))}
          </View>
          <Text style={styles.sectionLabel}>Status</Text>
          <View style={styles.chipRow}>
            {statusFilters.map((item) => (
              <Chip key={item} label={item} selected={selectedStatus === item} onPress={() => setSelectedStatus(item)} />
            ))}
          </View>
          <Text style={styles.sectionLabel}>Date Range</Text>
          <View style={styles.chipRow}>
            {dateFilters.map((item) => (
              <Chip key={item} label={item} selected={selectedDate === item} onPress={() => setSelectedDate(item)} />
            ))}
          </View>
        </Card>

        <Card>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <View style={styles.sectionActions}>
              <Pressable onPress={() => void loadTransactions()}>
                <Text style={styles.link}>Refresh</Text>
              </Pressable>
              {selectedCardId ? (
                <Pressable disabled={isSyncingProvider} onPress={() => void handleProviderSync()}>
                  <Text style={styles.link}>
                    {isSyncingProvider ? 'Syncing...' : 'Sync'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          {filteredTransactions.length === 0 ? (
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading transactions...' : 'No transactions found.'}
            </Text>
          ) : (
            filteredTransactions.map((item) => (
              <ListItem
                key={item.id}
                title={item.merchant}
                subtitle={`${item.cardName} - ${item.time} - ${item.id}`}
                onPress={() =>
                  navigation.navigate('VirtualCardTransactionDetailsScreen', {
                    transactionId: item.id,
                    cardId: item.cardId || selectedCardId,
                    transaction: item,
                  })
                }
                left={
                  <View style={styles.iconBubble}>
                    <Ionicons name={item.icon as any} size={18} color={colors.primary} />
                  </View>
                }
                right={
                  <Text style={[styles.amount, item.type === 'credit' ? styles.amountPositive : styles.amountNegative]}>
                    {formatSignedAmount(item.amount, activeCurrency)}
                  </Text>
                }
              />
            ))
          )}
          {page < totalPages ? (
            <View style={styles.loadMoreWrap}>
              <Button
                label={isLoadingMore ? 'Loading...' : 'Load More'}
                variant="secondary"
                disabled={isLoadingMore}
                onPress={() => void loadTransactions(page + 1, true)}
              />
            </View>
          ) : null}
        </Card>

        <Button
          label={isDownloading ? 'Preparing...' : 'Download Statement'}
          variant="secondary"
          disabled={isDownloading}
          onPress={() => void handleDownloadStatement()}
        />
      </ScrollView>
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
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    summaryCard: {
      marginBottom: spacing.m,
    },
    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    summaryTitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.text,
    },
    summarySubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    summaryIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    sectionActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    sectionLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.body,
      marginTop: spacing.s,
      marginBottom: spacing.s,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    link: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    iconBubble: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    amount: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    amountPositive: {
      color: colors.success,
    },
    amountNegative: {
      color: colors.danger,
    },
    errorCard: {
      marginBottom: spacing.m,
      gap: spacing.s,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      paddingVertical: spacing.s,
    },
    loadMoreWrap: {
      marginTop: spacing.m,
    },
  });
