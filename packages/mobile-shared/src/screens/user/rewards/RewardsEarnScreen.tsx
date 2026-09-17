import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type Mission = {
  id: string;
  title: string;
  subtitle: string;
  progress: number;
  icon: string;
  points: number;
};

type Boost = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
};

const normalizeMission = (row: any, index: number): Mission => ({
  id: String(row?.id ?? `mission-${index}`),
  title: String(row?.title ?? 'Mission'),
  subtitle: String(row?.subtitle ?? ''),
  progress: Math.max(0, Math.min(1, Number(row?.progress ?? 0))),
  icon: String(row?.icon ?? 'sparkles-outline'),
  points: Number(row?.points ?? 0),
});

const normalizeBoost = (row: any, index: number): Boost => ({
  id: String(row?.id ?? `boost-${index}`),
  title: String(row?.title ?? 'Partner'),
  subtitle: String(row?.subtitle ?? ''),
  icon: String(row?.icon ?? 'sparkles-outline'),
});

export function RewardsEarnScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, gradients, shadows, isDark), [colors, gradients, shadows, isDark]);

  const earnQuery = useQuery({
    queryKey: ['rewards-earn'],
    queryFn: () => userService.getRewardsEarnData(),
  });

  const missions = useMemo(
    () => (Array.isArray(earnQuery.data?.missions) ? earnQuery.data.missions.map((row: any, index: number) => normalizeMission(row, index)) : []),
    [earnQuery.data?.missions],
  );
  const boosts = useMemo(
    () => (Array.isArray(earnQuery.data?.boosts) ? earnQuery.data.boosts.map((row: any, index: number) => normalizeBoost(row, index)) : []),
    [earnQuery.data?.boosts],
  );

  const totalProgress = useMemo(() => {
    const remoteProgress = Number(earnQuery.data?.total_progress);
    if (Number.isFinite(remoteProgress)) {
      return Math.max(0, Math.min(100, Math.round(remoteProgress)));
    }
    if (!missions.length) return 0;
    const sum = missions.reduce((acc, item) => acc + item.progress, 0);
    return Math.round((sum / missions.length) * 100);
  }, [earnQuery.data?.total_progress, missions]);

  const errorText = earnQuery.isError
    ? extractApiErrorMessage(earnQuery.error, 'Unable to load reward missions right now.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Earn Rewards"
        subtitle="Complete missions and use partner campaigns"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      {earnQuery.isLoading && !earnQuery.data ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading reward missions</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
            <Text style={styles.heroLabel}>Mission Tracker</Text>
            <Text style={styles.heroValue}>{totalProgress}% complete</Text>
            <Text style={styles.heroSubtitle}>Finish active missions to unlock more reward points.</Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${totalProgress}%` }]} />
            </View>
          </LinearGradient>

          <Card>
            <Text style={styles.sectionTitle}>Active Missions</Text>
            {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
            {!missions.length && !errorText ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="sparkles-outline" size={22} color={colors.primary} />
                <Text style={styles.emptyTitle}>No active missions</Text>
                <Text style={styles.emptySubtitle}>New reward missions will appear here once they are available.</Text>
              </View>
            ) : null}
            {missions.map((mission) => {
              const progressPercent = Math.round(mission.progress * 100);
              return (
                <View key={mission.id} style={styles.missionCard}>
                  <View style={styles.missionHeader}>
                    <View style={styles.iconBubble}>
                      <Ionicons name={mission.icon as any} size={18} color={colors.primary} />
                    </View>
                    <View style={styles.missionBody}>
                      <Text style={styles.missionTitle}>{mission.title}</Text>
                      <Text style={styles.missionSubtitle} numberOfLines={2}>{mission.subtitle}</Text>
                    </View>
                    <View style={styles.pointsPill}>
                      <Text style={styles.pointsPillText}>{mission.points} pts</Text>
                    </View>
                  </View>
                  <View style={styles.progressTrackMuted}>
                    <View style={[styles.progressFillMuted, { width: `${progressPercent}%` }]} />
                  </View>
                  <Text style={styles.progressHint}>{progressPercent}% complete</Text>
                </View>
              );
            })}
          </Card>

          <Card>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Partner Boosts</Text>
              <Pressable onPress={() => navigation.navigate('MyOffersScreen')}>
                <Text style={styles.link}>Open offers</Text>
              </Pressable>
            </View>
            {!boosts.length ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="gift-outline" size={22} color={colors.primary} />
                <Text style={styles.emptyTitle}>No partner boosts yet</Text>
                <Text style={styles.emptySubtitle}>Partner campaigns and boosted rewards will show up here.</Text>
              </View>
            ) : null}
            {boosts.map((boost) => (
              <Pressable key={boost.id} style={styles.boostRow} onPress={() => navigation.navigate('MyOffersScreen')}>
                <View style={styles.iconBubble}>
                  <Ionicons name={boost.icon as any} size={18} color={colors.primary} />
                </View>
                <View style={styles.missionBody}>
                  <Text style={styles.missionTitle}>{boost.title}</Text>
                  <Text style={styles.missionSubtitle} numberOfLines={2}>{boost.subtitle || 'Partner rewards available now.'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.body} />
              </Pressable>
            ))}
            <View style={styles.actionStack}>
              <Button label="Explore Partner Offers" variant="secondary" onPress={() => navigation.navigate('MyOffersScreen')} />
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
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.86)',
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
      fontSize: 14,
      color: colors.text,
    },
    emptySubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      textAlign: 'center',
    },
    missionCard: {
      borderRadius: radius.l,
      padding: spacing.s,
      marginBottom: spacing.s,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    missionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    iconBubble: {
      width: 38,
      height: 38,
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    missionBody: {
      flex: 1,
      minWidth: 0,
    },
    missionTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    missionSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    pointsPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    pointsPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    progressTrackMuted: {
      marginTop: spacing.s,
      height: 8,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.background : colors.surface,
      overflow: 'hidden',
    },
    progressFillMuted: {
      height: '100%',
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    progressHint: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    boostRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    actionStack: {
      gap: spacing.s,
      marginTop: spacing.s,
    },
  });
