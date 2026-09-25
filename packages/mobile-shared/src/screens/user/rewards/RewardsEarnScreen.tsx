import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { ActionButton, SectionLabel, ServiceNote, ServicePage, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { MissionRow } from './RewardsScreen';
import { formatPoints, useRewardsEarn } from './rewardsData';

/** Every way to earn right now: missions with their progress, and partner boosts. */
export function RewardsEarnScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const earn = useRewardsEarn();

  const open = earn.missions.filter((mission) => mission.progress < 1);
  const done = earn.missions.filter((mission) => mission.progress >= 1);
  const onTheTable = open.reduce((sum, mission) => sum + mission.points, 0);

  return (
    <ServicePage title="Earn points" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}>
      {earn.error ? (
        <>
          <ServiceNote tone="danger">{earn.error}</ServiceNote>
          <View style={styles.retry}>
            <ActionButton label="Try again" onPress={() => void earn.refetch()} />
          </View>
        </>
      ) : null}

      {onTheTable > 0 ? (
        <View style={styles.banner}>
          <AppIcon name="sparkle" size={20} color={colors.primary} weight="fill" />
          <Text style={styles.bannerText}>
            <Text style={styles.bannerStrong}>{formatPoints(onTheTable)}</Text> waiting in {open.length}{' '}
            {open.length === 1 ? 'mission' : 'missions'}
          </Text>
        </View>
      ) : null}

      <SectionLabel>Missions</SectionLabel>
      <View style={styles.card}>
        {open.length ? (
          open.map((mission, index) => <MissionRow key={mission.id} mission={mission} first={index === 0} />)
        ) : (
          <Text style={styles.empty}>
            {earn.isLoading ? 'Loading…' : 'You’ve done them all. New ones arrive soon.'}
          </Text>
        )}
      </View>

      {earn.boosts.length ? (
        <>
          <SectionLabel style={styles.gap}>Boosts</SectionLabel>
          <View style={styles.card}>
            {earn.boosts.map((boost, index) => (
              <View key={boost.id} style={[styles.boost, index > 0 && styles.border]}>
                <View style={styles.boostIcon}>
                  <AppIcon ionicon={boost.icon as any} size={18} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.boostTitle}>{boost.title}</Text>
                  {boost.subtitle ? <Text style={styles.boostBody}>{boost.subtitle}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {done.length ? (
        <>
          <SectionLabel style={styles.gap}>Completed</SectionLabel>
          <View style={styles.card}>
            {done.map((mission, index) => (
              <MissionRow key={mission.id} mission={mission} first={index === 0} />
            ))}
          </View>
        </>
      ) : null}

      <ServiceNote icon="info" style={styles.gap}>
        Points land a few minutes after a qualifying payment. Refunded payments don’t count.
      </ServiceNote>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    retry: {
      marginTop: spacing.m,
    },
    gap: {
      marginTop: spacing.m,
    },
    banner: {
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    bannerText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    bannerStrong: {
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
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    boost: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 6,
    },
    border: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    boostIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    boostTitle: {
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
  });
