import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, Input, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { GiftHistoryRecord, resolveStatusTone } from './types';

const statusFilters = ['All', 'Issued', 'Pending', 'Failed'];

export function GiftHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const historyQuery = useQuery({
    queryKey: ['gift-card-history'],
    queryFn: () => userService.getGiftCardHistory(),
    staleTime: 20_000,
  });

  const records = useMemo(
    () => extractList<any>(historyQuery.data, 'gift_cards') as GiftHistoryRecord[],
    [historyQuery.data],
  );
  const errorText = historyQuery.isError
    ? extractApiErrorMessage(historyQuery.error, 'Failed to load gift card history.')
    : null;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return records.filter((item) => {
      const statusText = String(item.status_text ?? item.status ?? '').toLowerCase();
      const matchesStatus = statusFilter === 'All' || statusText.includes(statusFilter.toLowerCase());
      const matchesSearch =
        !query ||
        String(item.reference ?? '').toLowerCase().includes(query) ||
        String(item.brand_name ?? '').toLowerCase().includes(query) ||
        String(item.product_name ?? '').toLowerCase().includes(query) ||
        String(item.recipient_name ?? '').toLowerCase().includes(query) ||
        String(item.recipient_email ?? '').toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [records, search, statusFilter]);

  const summary = useMemo(() => {
    const pending = filtered.filter((item) => String(item.status ?? '').toLowerCase().includes('pending')).length;
    const delivered = filtered.filter((item) => !String(item.status ?? '').toLowerCase().includes('pending') && !String(item.status ?? '').toLowerCase().includes('fail')).length;
    const countries = new Set(filtered.map((item) => String(item.country_code ?? '').trim()).filter(Boolean)).size;
    return {
      total: filtered.length,
      pending,
      delivered,
      countries,
    };
  }, [filtered]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Gift Card History"
        subtitle="Track issued and pending cards"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryBlock}>
            <Text style={styles.summaryLabel}>Cards</Text>
            <Text style={styles.summaryValue}>{summary.total}</Text>
          </View>
          <View style={styles.summaryBlock}>
            <Text style={styles.summaryLabel}>Issued</Text>
            <Text style={styles.summaryValue}>{summary.delivered}</Text>
          </View>
          <View style={styles.summaryBlock}>
            <Text style={styles.summaryLabel}>Pending</Text>
            <Text style={styles.summaryValue}>{summary.pending}</Text>
          </View>
          <View style={styles.summaryBlock}>
            <Text style={styles.summaryLabel}>Countries</Text>
            <Text style={styles.summaryValue}>{summary.countries}</Text>
          </View>
        </View>

        <Card>
          <Input label="Search" placeholder="Reference, brand, recipient" value={search} onChangeText={setSearch} />
          <View style={styles.filterRow}>
            {statusFilters.map((item) => (
              <Chip key={item} label={item} selected={statusFilter === item} onPress={() => setStatusFilter(item)} />
            ))}
          </View>
        </Card>

        <Card>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Gift Transactions</Text>
            <Pressable onPress={() => navigation.navigate('GiftScreen')}>
              <Text style={styles.link}>Buy Gift Card</Text>
            </Pressable>
          </View>

          {historyQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Loading gift history...</Text>
            </View>
          ) : null}

          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          {!historyQuery.isLoading && !filtered.length ? (
            <View style={styles.emptyWrap}>
              <AppIcon ionicon="gift-outline" size={24} color={colors.primary} />
              <Text style={styles.emptyTitle}>No gift card activity</Text>
              <Text style={styles.emptySubtitle}>Issued gift cards will appear here.</Text>
            </View>
          ) : null}

          {filtered.map((item) => {
            const tone = resolveStatusTone(item.status_text || item.status);
            return (
              <Pressable
                key={`${item.id}-${item.reference}`}
                style={styles.historyCard}
                onPress={() => navigation.navigate('GiftDetailsScreen', { reference: item.reference, record: item })}
              >
                <View style={styles.rowTop}>
                  <View style={styles.iconCircle}>
                    <AppIcon ionicon="gift-outline" size={16} color={colors.primary} />
                  </View>
                  <View style={styles.rowBody}>
                    <View style={styles.rowHeader}>
                      <Text style={styles.brandName} numberOfLines={1}>{item.brand_name || item.product_name}</Text>
                      <View
                        style={[
                          styles.statusBadge,
                          tone === 'success' ? styles.badgeSuccess : tone === 'warning' ? styles.badgeWarning : styles.badgeDanger,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            tone === 'success' ? styles.statusSuccessText : tone === 'warning' ? styles.statusWarningText : styles.statusDangerText,
                          ]}
                        >
                          {item.status_text || item.status}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.metaText} numberOfLines={1}>{item.recipient_name} - {item.recipient_email}</Text>
                    <Text style={styles.metaText} numberOfLines={1}>{item.product_name} - {item.country_name || item.country_code || 'Digital'}</Text>
                    <View style={styles.bottomRow}>
                      <Text style={styles.referenceText}>Ref {item.reference}</Text>
                      <Text style={styles.timeText}>{item.created_at_diff || item.created_at || 'Recent'}</Text>
                    </View>
                  </View>
                  <View style={styles.amountCol}>
                    <Text style={styles.amount}>{formatCurrencyAmount(Number(item.source_total_debit ?? 0), String(item.source_currency || 'USD') as any)}</Text>
                    <Text style={styles.amountMeta}>Gets {formatCurrencyAmount(Number(item.recipient_total ?? 0), String(item.recipient_currency || item.source_currency || 'USD') as any)}</Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    summaryCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    summaryBlock: {
      minWidth: '47%',
      flex: 1,
      paddingVertical: spacing.xs,
    },
    summaryLabel: { fontFamily: fonts.regular, color: colors.body, fontSize: 12 },
    summaryValue: { marginTop: 2, fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap' },
    listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s, gap: spacing.s },
    listTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    link: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    emptyWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl, gap: spacing.s },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    emptySubtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, textAlign: 'center' },
    historyCard: {
      borderRadius: radius.l,
      padding: spacing.m,
      marginTop: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    rowBody: { flex: 1, minWidth: 0 },
    rowHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.s },
    brandName: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    metaText: { marginTop: 2, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    bottomRow: { marginTop: spacing.s, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s },
    referenceText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary, flex: 1 },
    timeText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    amountCol: { alignItems: 'flex-end', minWidth: 96 },
    amount: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, textAlign: 'right' },
    amountMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: 11, color: colors.body, textAlign: 'right' },
    statusBadge: { paddingHorizontal: spacing.s, paddingVertical: 4, borderRadius: radius.max },
    badgeSuccess: { backgroundColor: isDark ? 'rgba(16,185,129,0.22)' : 'rgba(16,185,129,0.12)' },
    badgeWarning: { backgroundColor: isDark ? 'rgba(245,158,11,0.22)' : 'rgba(245,158,11,0.14)' },
    badgeDanger: { backgroundColor: isDark ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.12)' },
    statusText: { fontFamily: fonts.bold, fontSize: 10 },
    statusSuccessText: { color: colors.success },
    statusWarningText: { color: colors.warning },
    statusDangerText: { color: colors.danger },
  });

