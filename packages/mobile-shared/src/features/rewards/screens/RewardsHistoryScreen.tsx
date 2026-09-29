import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { PageHeader, ServiceNote, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { ActivityRow } from './RewardsScreen';
import { type RewardActivity, formatPoints, useRewardsHistory } from '../rewardsData';

type Filter = 'all' | 'earned' | 'redeemed';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'earned', label: 'Earned' },
  { key: 'redeemed', label: 'Used' },
];

const monthOf = (at?: string) => {
  const date = at ? new Date(at) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : 'Earlier';
};

/** Every point in and out, month by month. */
export function RewardsHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const history = useRewardsHistory();
  const [filter, setFilter] = useState<Filter>('all');

  const shown = history.items.filter(
    (item) => filter === 'all' || (filter === 'earned' ? item.kind === 'earned' : item.kind !== 'earned'),
  );
  const months = useMemo(() => {
    const groups: Array<{ month: string; items: RewardActivity[]; net: number }> = [];
    shown.forEach((item) => {
      const month = monthOf(item.at);
      let group = groups.find((row) => row.month === month);
      if (!group) {
        group = { month, items: [], net: 0 };
        groups.push(group);
      }
      group.items.push(item);
      group.net += item.points;
    });
    return groups;
  }, [shown]);

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Points history" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <View style={styles.filters}>
        {FILTERS.map((item) => (
          <Pressable
            key={item.key}
            style={[styles.filter, filter === item.key && styles.filterOn]}
            onPress={() => setFilter(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === item.key }}
          >
            <Text style={[styles.filterText, filter === item.key && styles.filterTextOn]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface} refreshing={history.isRefetching} onRefresh={() => void history.refetch()} />}
      >
        {history.error ? <ServiceNote tone="danger">{history.error}</ServiceNote> : null}
        {months.length ? (
          months.map((group) => (
            <View key={group.month} style={styles.group}>
              <View style={styles.groupHead}>
                <Text style={styles.groupTitle}>{group.month}</Text>
                <Text style={[styles.groupNet, group.net >= 0 ? styles.net : styles.netOut]}>
                  {group.net >= 0 ? '+' : '−'}
                  {formatPoints(group.net)}
                </Text>
              </View>
              <View style={styles.card}>
                {group.items.map((item, index) => (
                  <ActivityRow key={item.id} item={item} first={index === 0} />
                ))}
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.empty}>
            {history.isLoading ? 'Loading…' : filter === 'all' ? 'No points yet.' : 'Nothing here yet.'}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    filters: {
      flexDirection: 'row',
      marginHorizontal: spacing.m,
      marginBottom: spacing.s,
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    filter: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
    },
    filterOn: {
      backgroundColor: colors.surface,
    },
    filterText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    filterTextOn: {
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    group: {
      marginTop: spacing.m,
    },
    groupHead: {
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    groupTitle: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    groupNet: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    net: {
      color: colors.success,
    },
    netOut: {
      color: colors.muted,
    },
    card: {
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    empty: {
      marginTop: spacing.xl,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
