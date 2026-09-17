import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, StatCard, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type RewardSummary = {
  total_points: number;
  available_points: number;
  points_this_month: number;
  points_redeemed: number;
  points_expiring: number;
  next_tier_target: number;
  tier: string;
};

type RewardRecentItem = {
  id: string;
  title: string;
  subtitle: string;
  points: number;
  type: 'earned' | 'redeemed' | 'expired';
};

type RewardWay = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  points: number;
};

const formatPoints = (value: number) => `${Math.abs(Math.round(value)).toLocaleString()} pts`;

const normalizeSummary = (summary: any): RewardSummary => ({
  total_points: Number(summary?.total_points ?? summary?.available_points ?? 0),
  available_points: Number(summary?.available_points ?? summary?.total_points ?? 0),
  points_this_month: Number(summary?.points_this_month ?? 0),
  points_redeemed: Number(summary?.points_redeemed ?? 0),
  points_expiring: Number(summary?.points_expiring ?? 0),
  next_tier_target: Math.max(1000, Number(summary?.next_tier_target ?? 5000)),
  tier: String(summary?.tier ?? 'Starter'),
});

const normalizeRecent = (row: any, index: number): RewardRecentItem => ({
  id: String(row?.id ?? `reward-recent-${index}`),
  title: String(row?.title ?? 'Reward activity'),
  subtitle: String(row?.subtitle ?? ''),
  points: Number(row?.points ?? 0),
  type:
    String(row?.type ?? 'earned').toLowerCase() === 'redeemed'
      ? 'redeemed'
      : String(row?.type ?? 'earned').toLowerCase() === 'expired'
        ? 'expired'
        : 'earned',
});

const normalizeWay = (row: any, index: number): RewardWay => ({
  id: String(row?.id ?? `reward-way-${index}`),
  title: String(row?.title ?? 'Reward mission'),
  subtitle: String(row?.subtitle ?? ''),
  icon: String(row?.icon ?? 'sparkles-outline'),
  points: Number(row?.points ?? 0),
});

export function RewardsScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);

  const rewardsQuery = useQuery({
    queryKey: ['rewards-overview'],
    queryFn: () => userService.getRewardsOverview(),
  });

  const summary = useMemo(() => normalizeSummary(rewardsQuery.data?.summary), [rewardsQuery.data?.summary]);
  const recent = useMemo(
    () => (Array.isArray(rewardsQuery.data?.recent) ? rewardsQuery.data.recent.map((row: any, index: number) => normalizeRecent(row, index)) : []),
    [rewardsQuery.data?.recent],
  );
  const waysToEarn = useMemo(
    () => (Array.isArray(rewardsQuery.data?.ways_to_earn) ? rewardsQuery.data.ways_to_earn.map((row: any, index: number) => normalizeWay(row, index)).slice(0, 4) : []),
    [rewardsQuery.data?.ways_to_earn],
  );

  const progress = Math.min(summary.next_tier_target > 0 ? summary.available_points / summary.next_tier_target : 0, 1);
  const expiringText =
    summary.points_expiring > 0
      ? `${formatPoints(summary.points_expiring)} expires within 30 days`
      : 'No points expiring soon';
  const errorText = rewardsQuery.isError
    ? extractApiErrorMessage(rewardsQuery.error, 'Unable to load rewards right now.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Rewards"
        subtitle="Points, cashback, and partner missions"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      {rewardsQuery.isLoading && !rewardsQuery.data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading rewards</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={rewardsQuery.isRefetching}
              onRefresh={() => rewardsQuery.refetch()}
              tintColor={colors.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroPill}>
                <Ionicons name="trophy-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>{summary.tier} tier</Text>
              </View>
              <View style={styles.heroPill}>
                <Ionicons name="flash-outline" size={14} color={colors.white} />
                <Text style={styles.heroPillText}>{formatPoints(summary.points_this_month)} this month</Text>
              </View>
            </View>

            <Text style={styles.heroLabel}>Available reward balance</Text>
            <Text style={styles.heroValue}>{formatPoints(summary.available_points)}</Text>
            <Text style={styles.heroSubtitle}>{expiringText}</Text>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
            <Text style={styles.progressText}>
              {formatPoints(Math.max(summary.next_tier_target - summary.available_points, 0))} to the next target
            </Text>
          </LinearGradient>

          <View style={styles.statsRow}>
            <StatCard label="Earned" value={formatPoints(summary.points_this_month)} helper="This month" />
            <StatCard label="Redeemed" value={formatPoints(summary.points_redeemed)} helper="Lifetime" />
            <StatCard label="Tracked" value={formatPoints(summary.total_points)} helper="Total points" />
          </View>

          <Card>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.quickRow}>
              <Pressable style={styles.quickAction} onPress={() => navigation.navigate('RewardsRedeemScreen')}>
                <Ionicons name="gift-outline" size={18} color={colors.primary} />
                <Text style={styles.quickLabel}>Redeem</Text>
              </Pressable>
              <Pressable style={styles.quickAction} onPress={() => navigation.navigate('RewardsHistoryScreen')}>
                <Ionicons name="time-outline" size={18} color={colors.primary} />
                <Text style={styles.quickLabel}>History</Text>
              </Pressable>
              <Pressable style={styles.quickAction} onPress={() => navigation.navigate('RewardsEarnScreen')}>
                <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
                <Text style={styles.quickLabel}>Earn More</Text>
              </Pressable>
            </View>
          </Card>

          <Card>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Recent Points</Text>
              <Pressable onPress={() => navigation.navigate('RewardsHistoryScreen')}>
                <Text style={styles.link}>View all</Text>
              </Pressable>
            </View>
            {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
            {!recent.length && !errorText ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="trophy-outline" size={22} color={colors.primary} />
                <Text style={styles.emptyTitle}>No reward activity yet</Text>
                <Text style={styles.emptySubtitle}>Eligible payments and missions will show up here.</Text>
              </View>
            ) : null}
            {recent.map((item) => (
              <View key={item.id} style={styles.rewardRow}>
                <View style={styles.iconBubble}>
                  <Ionicons
                    name={item.type === 'earned' ? 'add-circle-outline' : item.type === 'expired' ? 'time-outline' : 'remove-circle-outline'}
                    size={18}
                    color={item.type === 'earned' ? colors.success : item.type === 'expired' ? colors.warning : colors.danger}
                  />
                </View>
                <View style={styles.rewardBody}>
                  <Text style={styles.rewardTitle}>{item.title}</Text>
                  <Text style={styles.rewardSubtitle} numberOfLines={2}>
                    {item.subtitle || 'Rewards activity posted to your wallet.'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.rewardPoints,
                    item.type === 'earned' ? styles.rewardPositive : item.type === 'expired' ? styles.rewardWarning : styles.rewardNegative,
                  ]}
                >
                  {item.points >= 0 ? '+' : '-'}{formatPoints(item.points)}
                </Text>
              </View>
            ))}
          </Card>

          <Card>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Ways to Earn</Text>
              <Pressable onPress={() => navigation.navigate('RewardsEarnScreen')}>
                <Text style={styles.link}>Open missions</Text>
              </Pressable>
            </View>
            {!waysToEarn.length ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="sparkles-outline" size={22} color={colors.primary} />
                <Text style={styles.emptyTitle}>No active missions</Text>
                <Text style={styles.emptySubtitle}>Reward campaigns will appear here once they become available.</Text>
              </View>
            ) : null}
            {waysToEarn.map((item) => (
              <View key={item.id} style={styles.rewardRow}>
                <View style={styles.iconBubble}>
                  <Ionicons name={item.icon as any} size={18} color={colors.primary} />
                </View>
                <View style={styles.rewardBody}>
                  <Text style={styles.rewardTitle}>{item.title}</Text>
                  <Text style={styles.rewardSubtitle} numberOfLines={2}>{item.subtitle}</Text>
                </View>
                <View style={styles.pointsPill}>
                  <Text style={styles.pointsPillText}>{item.points} pts</Text>
                </View>
              </View>
            ))}
            <View style={styles.footerActions}>
              <Button label="Explore Reward Partners" variant="secondary" onPress={() => navigation.navigate('MyOffersScreen')} />
              <Button label="Browse Coupons" onPress={() => navigation.navigate('CouponsScreen')} />
            </View>
          </Card>
        </ScrollView>
      )}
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
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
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
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroLabel: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.88)',
    },
    progressTrack: {
      marginTop: spacing.m,
      height: 8,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.2)',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: radius.max,
      backgroundColor: colors.white,
    },
    progressText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.82)',
    },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    link: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    quickRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    quickAction: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    quickLabel: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    rewardRow: {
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
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rewardBody: {
      flex: 1,
      minWidth: 0,
    },
    rewardTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    rewardSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    rewardPoints: {
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    rewardPositive: {
      color: colors.success,
    },
    rewardWarning: {
      color: colors.warning,
    },
    rewardNegative: {
      color: colors.danger,
    },
    pointsPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    pointsPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    emptyWrap: {
      alignItems: 'center',
      paddingVertical: spacing.l,
      gap: spacing.xs,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    emptySubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    footerActions: {
      gap: spacing.s,
      marginTop: spacing.s,
    },
  });
