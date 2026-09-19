import React, { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useQuery } from '@tanstack/react-query';
import { Chip, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type FilterType = 'all' | 'earned' | 'redeemed' | 'expired';

type RewardHistoryItem = {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  points: number;
  type: 'earned' | 'redeemed' | 'expired';
  status: string;
};

const FILTERS: Array<{ key: FilterType; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'earned', label: 'Earned' },
  { key: 'redeemed', label: 'Redeemed' },
  { key: 'expired', label: 'Expired' },
];

const formatPoints = (value: number) => `${Math.abs(Math.round(value)).toLocaleString()} pts`;

const formatDateTime = (value: unknown) => {
  const text = String(value ?? '').trim();
  if (!text) return 'Recent';
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return text;
  return new Date(parsed).toLocaleString();
};

const mapRewardHistory = (data: any): RewardHistoryItem[] => {
  const rows = extractList<any>(data, 'histories');
  return rows.map((row, index) => {
    const typeRaw = String(row?.type ?? '').trim().toLowerCase();
    const direction = String(row?.direction ?? '').trim().toLowerCase();
    const amount = Number(row?.points ?? row?.amount ?? 0);
    const negative = amount < 0 || direction === 'debit' || typeRaw.includes('redeem') || typeRaw.includes('expire');
    const points = negative ? -Math.abs(amount) : Math.abs(amount);
    const type: RewardHistoryItem['type'] = typeRaw.includes('expire')
      ? 'expired'
      : negative
        ? 'redeemed'
        : 'earned';

    return {
      id: String(row?.id ?? row?.reference ?? `reward-history-${index}`),
      title:
        String(row?.title ?? '').trim() ||
        (type === 'earned' ? 'Reward earned' : type === 'expired' ? 'Reward expired' : 'Reward redeemed'),
      subtitle:
        String(row?.subtitle ?? '').trim() ||
        (type === 'earned'
          ? 'Reward points posted to your balance.'
          : type === 'expired'
            ? 'Unused points expired from an active reward lot.'
            : 'Points were redeemed for wallet cashback.'),
      date: formatDateTime(row?.created_at ?? row?.date),
      points,
      type,
      status: String(row?.status ?? row?.status_text ?? 'Completed').trim() || 'Completed',
    };
  });
};

export function RewardsHistoryScreen() {
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');

  const historyQuery = useQuery({
    queryKey: ['rewards-history'],
    queryFn: () => userService.getRewardsHistory(),
  });

  const rewardHistory = useMemo(() => mapRewardHistory(historyQuery.data), [historyQuery.data]);
  const filtered = useMemo(
    () => (activeFilter === 'all' ? rewardHistory : rewardHistory.filter((item) => item.type === activeFilter)),
    [activeFilter, rewardHistory],
  );

  const earned = rewardHistory.filter((item) => item.points > 0).reduce((sum, item) => sum + item.points, 0);
  const redeemed = rewardHistory.filter((item) => item.points < 0 && item.type === 'redeemed').reduce((sum, item) => sum + Math.abs(item.points), 0);
  const expired = rewardHistory.filter((item) => item.type === 'expired').reduce((sum, item) => sum + Math.abs(item.points), 0);
  const errorText = historyQuery.isError
    ? extractApiErrorMessage(historyQuery.error, 'Failed to load rewards history.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Rewards History" subtitle="Track every point earned and redeemed" />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={historyQuery.isRefetching}
            onRefresh={() => historyQuery.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>Points Summary</Text>
              <Text style={styles.heroValue}>{formatPoints(earned)}</Text>
              <Text style={styles.heroSubtitle}>Net balance change from posted reward events</Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="time-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>{rewardHistory.length} entries</Text>
            </View>
          </View>
          <View style={styles.heroStatsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Redeemed</Text>
              <Text style={styles.statValue}>{formatPoints(redeemed)}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Expired</Text>
              <Text style={styles.statValue}>{formatPoints(expired)}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Net</Text>
              <Text style={styles.statValue}>{formatPoints(earned - redeemed - expired)}</Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.filterRow}>
          {FILTERS.map((filter) => (
            <Chip key={filter.key} label={filter.label} selected={activeFilter === filter.key} onPress={() => setActiveFilter(filter.key)} />
          ))}
        </View>

        <View style={styles.listCard}>
          {historyQuery.isLoading && !historyQuery.data ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Loading rewards history...</Text>
            </View>
          ) : null}
          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
          {!historyQuery.isLoading && !filtered.length ? (
            <View style={styles.emptyWrap}>
              <AppIcon ionicon="gift-outline" size={24} color={colors.primary} />
              <Text style={styles.emptyTitle}>No rewards activity yet</Text>
              <Text style={styles.emptySubtitle}>Earned and redeemed points will appear here once activity posts.</Text>
            </View>
          ) : null}
          {filtered.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <View style={styles.iconBubble}>
                <AppIcon
                  ionicon={item.type === 'earned' ? 'add-circle-outline' : item.type === 'expired' ? 'time-outline' : 'remove-circle-outline'}
                  size={18}
                  color={item.type === 'earned' ? colors.success : item.type === 'expired' ? colors.warning : colors.danger}
                />
              </View>
              <View style={styles.itemBody}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemSubtitle} numberOfLines={2}>{item.subtitle}</Text>
                <Text style={styles.itemDate}>{item.date}</Text>
                <View style={[styles.statusPill, item.type === 'expired' && styles.statusExpired, item.type === 'redeemed' && styles.statusRedeemed]}>
                  <Text style={[styles.statusText, item.type === 'expired' && styles.statusExpiredText, item.type === 'redeemed' && styles.statusRedeemedText]}>{item.status}</Text>
                </View>
              </View>
              <Text style={[styles.itemPoints, item.type === 'earned' ? styles.pointsPositive : item.type === 'expired' ? styles.pointsWarning : styles.pointsNegative]}>
                {item.points >= 0 ? '+' : '-'}{formatPoints(item.points)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  gradients: typeof import('../../../components/ui/theme').lightGradients,
  shadows: typeof import('../../../components/ui/theme').lightShadows,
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
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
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
      color: 'rgba(255,255,255,0.85)',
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
      color: 'rgba(255,255,255,0.8)',
    },
    statValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.m,
    },
    listCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: colors.borderLight,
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
    emptyWrap: {
      alignItems: 'center',
      paddingVertical: spacing.l,
      gap: spacing.xs,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
      fontSize: 14,
    },
    emptySubtitle: {
      fontFamily: fonts.regular,
      color: colors.body,
      fontSize: 12,
      textAlign: 'center',
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    iconBubble: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemBody: {
      flex: 1,
      minWidth: 0,
    },
    itemTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    itemSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    itemDate: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    itemPoints: {
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    pointsPositive: {
      color: colors.success,
    },
    pointsWarning: {
      color: colors.warning,
    },
    pointsNegative: {
      color: colors.danger,
    },
    statusPill: {
      marginTop: spacing.xs,
      alignSelf: 'flex-start',
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    statusExpired: {
      backgroundColor: `${colors.warning}20`,
    },
    statusRedeemed: {
      backgroundColor: `${colors.success}18`,
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
    statusExpiredText: {
      color: colors.warning,
    },
    statusRedeemedText: {
      color: colors.success,
    },
  });
