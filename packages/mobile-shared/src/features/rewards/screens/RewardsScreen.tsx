import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { HeaderIconButton, PageHeader, ServiceNote, fonts, radius, spacing } from '../../../ui';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  type Mission,
  type RewardActivity,
  formatPoints,
  nextTierAfter,
  useRewardsEarn,
  useRewardsOverview,
  useRewardsRedeem,
} from '../rewardsData';

/** Rewards: your points and what they're worth, how to earn more, and what happened lately. */
export function RewardsScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const overview = useRewardsOverview();
  const earn = useRewardsEarn();
  const redeem = useRewardsRedeem();
  const { summary } = overview;

  const worth = redeem.ratePerPoint > 0 ? summary.available * redeem.ratePerPoint : null;
  const nextTier = nextTierAfter(summary.tier);
  const progress = Math.min(1, summary.available / summary.nextTierTarget);
  const toGo = Math.max(0, summary.nextTierTarget - summary.available);

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Rewards"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton
            icon="history"
            label="Points history"
            onPress={() => navigation.navigate('RewardsHistoryScreen')}
          />
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface}
            refreshing={overview.isRefetching}
            onRefresh={() => {
              void overview.refetch();
              void earn.refetch();
              void redeem.refetch();
            }}
          />
        }
      >
        {overview.error ? <ServiceNote tone="danger">{overview.error}</ServiceNote> : null}

        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.tier}>
              <AppIcon name="rewards" size={13} color="#FFFFFF" weight="fill" />
              <Text style={styles.tierText}>{summary.tier}</Text>
            </View>
            <Text style={styles.heroMonth}>+{formatPoints(summary.thisMonth)} this month</Text>
          </View>
          <Text style={styles.heroLabel}>Your points</Text>
          <Text style={styles.heroPoints} numberOfLines={1} adjustsFontSizeToFit>
            {overview.isLoading ? '—' : Math.round(summary.available).toLocaleString('en-US')}
          </Text>
          {worth !== null ? (
            <Text style={styles.heroWorth}>Worth {formatMoney(worth, redeem.currency)} in cash</Text>
          ) : null}

          {nextTier ? (
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.max(3, progress * 100)}%` }]} />
              </View>
              <Text style={styles.progressText}>
                {toGo > 0 ? `${formatPoints(toGo)} to ${nextTier}` : `You’ve reached ${nextTier}`}
              </Text>
            </View>
          ) : null}

          <View style={styles.heroActions}>
            <Pressable
              style={({ pressed }) => [styles.heroPrimary, pressed && styles.pressed]}
              onPress={() => navigation.navigate('RewardsRedeemScreen')}
              accessibilityRole="button"
            >
              <AppIcon name="wallet" size={16} color={colors.primary} weight="fill" />
              <Text style={styles.heroPrimaryText}>Redeem</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.heroSecondary, pressed && styles.pressed]}
              onPress={() => navigation.navigate('RewardsEarnScreen')}
              accessibilityRole="button"
            >
              <AppIcon name="sparkle" size={16} color="#FFFFFF" weight="fill" />
              <Text style={styles.heroSecondaryText}>Earn more</Text>
            </Pressable>
          </View>
        </LinearGradient>

        {summary.expiring > 0 ? (
          <Pressable
            style={styles.expiring}
            onPress={() => navigation.navigate('RewardsRedeemScreen')}
            accessibilityRole="button"
          >
            <AppIcon name="clock" size={16} color={colors.warning} weight="fill" />
            <Text style={styles.expiringText}>
              <Text style={styles.bold}>{formatPoints(summary.expiring)}</Text> expire within 30 days. Redeem them
              first.
            </Text>
            <AppIcon name="chevronRight" size={14} color={colors.muted} weight="bold" />
          </Pressable>
        ) : null}

        <SectionHead title="Earn more" action="See all" onAction={() => navigation.navigate('RewardsEarnScreen')} />
        <View style={styles.card}>
          {earn.missions.length ? (
            earn.missions
              .slice(0, 3)
              .map((mission, index) => <MissionRow key={mission.id} mission={mission} first={index === 0} />)
          ) : (
            <Text style={styles.empty}>{earn.isLoading ? 'Loading…' : 'New missions will show up here.'}</Text>
          )}
        </View>

        {earn.boosts.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.boosts}>
            {earn.boosts.map((boost) => (
              <View key={boost.id} style={styles.boost}>
                <View style={styles.boostIcon}>
                  <AppIcon ionicon={boost.icon as any} size={18} color={colors.primary} />
                </View>
                <Text style={styles.boostTitle} numberOfLines={1}>
                  {boost.title}
                </Text>
                <Text style={styles.boostBody} numberOfLines={2}>
                  {boost.subtitle}
                </Text>
              </View>
            ))}
          </ScrollView>
        ) : null}

        <SectionHead
          title="Recent activity"
          action="History"
          onAction={() => navigation.navigate('RewardsHistoryScreen')}
        />
        <View style={styles.card}>
          {overview.recent.length ? (
            overview.recent
              .slice(0, 5)
              .map((item, index) => <ActivityRow key={item.id} item={item} first={index === 0} />)
          ) : (
            <Text style={styles.empty}>
              {overview.isLoading ? 'Loading…' : 'Pay a bill, send money or pay with your card to start earning.'}
            </Text>
          )}
        </View>

        <View style={styles.stats}>
          <Stat label="Earned this month" value={formatPoints(summary.thisMonth)} />
          <Stat label="Redeemed so far" value={formatPoints(summary.redeemed)} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionHead({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
        <Text style={styles.sectionAction}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** A mission with how far along it is and what it pays. */
export function MissionRow({ mission, first }: { key?: string; mission: Mission; first?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const done = mission.progress >= 1;
  return (
    <View style={[styles.row, !first && styles.rowBorder]}>
      <View style={[styles.rowIcon, done && styles.rowIconDone]}>
        <AppIcon
          name={done ? 'check' : undefined}
          ionicon={done ? undefined : (mission.icon as any)}
          size={18}
          color={done ? colors.white : colors.primary}
          weight="bold"
        />
      </View>
      <View style={styles.flex}>
        <View style={styles.rowHead}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {mission.title}
          </Text>
          <Text style={styles.reward}>+{formatPoints(mission.points)}</Text>
        </View>
        {mission.subtitle ? (
          <Text style={styles.rowBody} numberOfLines={2}>
            {mission.subtitle}
          </Text>
        ) : null}
        <View style={styles.missionTrack}>
          <View style={[styles.missionFill, { width: `${Math.max(4, mission.progress * 100)}%` }]} />
        </View>
        <Text style={styles.missionPct}>
          {done ? 'Done, points added' : `${Math.round(mission.progress * 100)}% there`}
        </Text>
      </View>
    </View>
  );
}

/** One line of points going in or out. */
export function ActivityRow({ item, first }: { key?: string; item: RewardActivity; first?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const earned = item.kind === 'earned';
  return (
    <View style={[styles.row, styles.rowCenter, !first && styles.rowBorder]}>
      <View style={[styles.rowIcon, !earned && styles.rowIconOut]}>
        <AppIcon
          name={earned ? 'sparkle' : item.kind === 'expired' ? 'clock' : 'wallet'}
          size={16}
          color={earned ? colors.primary : colors.muted}
          weight="fill"
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text style={styles.rowBody} numberOfLines={1}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.delta, earned ? styles.deltaIn : styles.deltaOut]}>
        {earned ? '+' : '−'}
        {formatPoints(item.points)}
      </Text>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    bold: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    hero: {
      marginTop: spacing.xs,
      padding: spacing.m + 2,
      borderRadius: radius.xl + 4,
    },
    heroTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    tier: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.s + 2,
      height: 26,
      borderRadius: 13,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    tierText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    heroMonth: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.8)',
    },
    heroLabel: {
      marginTop: spacing.m,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: 'rgba(255,255,255,0.75)',
    },
    heroPoints: {
      marginTop: 2,
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
      letterSpacing: -1,
    },
    heroWorth: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: '#CCFBEF',
    },
    progressWrap: {
      marginTop: spacing.m,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: 'rgba(255,255,255,0.2)',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: '#5EEAD4',
    },
    progressText: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: 'rgba(255,255,255,0.85)',
    },
    heroActions: {
      marginTop: spacing.m + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroPrimary: {
      flex: 1,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: 23,
      backgroundColor: '#FFFFFF',
    },
    heroPrimaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    heroSecondary: {
      flex: 1,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: 23,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroSecondaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    expiring: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(251,191,36,0.14)',
    },
    expiringText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    sectionHead: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionAction: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    card: {
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    empty: {
      paddingVertical: spacing.l,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 6,
    },
    rowCenter: {
      alignItems: 'center',
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowIconDone: {
      backgroundColor: colors.success,
    },
    rowIconOut: {
      backgroundColor: colors.surfaceAlt,
    },
    rowHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    rowTitle: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    reward: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    missionTrack: {
      marginTop: spacing.s,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.surfaceAlt,
      overflow: 'hidden',
    },
    missionFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    missionPct: {
      marginTop: 4,
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    boosts: {
      gap: spacing.s,
      paddingTop: spacing.s + 4,
    },
    boost: {
      width: 170,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    boostIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    boostTitle: {
      marginTop: spacing.s,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    boostBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    delta: {
      fontSize: 14,
      fontFamily: fonts.bold,
    },
    deltaIn: {
      color: colors.success,
    },
    deltaOut: {
      color: colors.muted,
    },
    stats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    stat: {
      flex: 1,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    statValue: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statLabel: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
