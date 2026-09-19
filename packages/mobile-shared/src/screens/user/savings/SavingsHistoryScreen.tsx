import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, gradients, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

const filters = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'active' },
  { label: 'Due', value: 'payment_due' },
  { label: 'Paused', value: 'paused' },
  { label: 'Matured', value: 'matured' },
];

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString();
};

const statusColors = (status: string, colors: any, isDark: boolean) => {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'matured') {
    return {
      bg: isDark ? 'rgba(16,185,129,0.16)' : 'rgba(16,185,129,0.12)',
      text: colors.success,
    };
  }
  if (normalized === 'payment_due' || normalized === 'paused') {
    return {
      bg: isDark ? 'rgba(234,179,8,0.18)' : 'rgba(234,179,8,0.12)',
      text: colors.warning,
    };
  }
  return {
    bg: isDark ? 'rgba(59,130,246,0.16)' : colors.primarySoft,
    text: colors.primary,
  };
};

export function SavingsHistoryScreen() {
  const navigation = useNavigation<any>();
  const [activeFilter, setActiveFilter] = useState(filters[0].value);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [summary, setSummary] = useState<Record<string, any>>({});
  const [plans, setPlans] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const activeCurrency = getActiveCurrency();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getSavingsHistory({
          limit: 100,
          status: activeFilter === 'all' ? undefined : activeFilter.toUpperCase(),
        });
        if (!mounted) return;
        setSummary(response?.summary && typeof response.summary === 'object' ? response.summary : {});
        setPlans(Array.isArray(response?.savings_plans) ? response.savings_plans : []);
        setActivities(Array.isArray(response?.recent_activity) ? response.recent_activity : []);
      } catch (error: any) {
        if (!mounted) return;
        setErrorText(extractApiErrorMessage(error, 'Savings history sync failed.'));
        setPlans([]);
        setActivities([]);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [activeFilter]);

  const counts = useMemo(
    () => ({
      active: plans.filter((item) => String(item?.status ?? '').trim().toLowerCase() === 'active').length,
      due: plans.filter((item) => String(item?.status ?? '').trim().toLowerCase() === 'payment_due').length,
      matured: plans.filter((item) => String(item?.status ?? '').trim().toLowerCase() === 'matured').length,
    }),
    [plans],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Savings History"
        subtitle="Plans and activity"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>Total Saved</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(Number(summary?.total_saved_wallet ?? summary?.total_saved ?? 0), activeCurrency as any)}
              </Text>
              <Text style={styles.heroSubtitle}>
                Next debit {summary?.next_debit ? formatDate(summary.next_debit) : 'not scheduled'}
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="time-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>{isLoading ? 'Syncing' : 'Plan ledger'}</Text>
            </View>
          </View>
          <View style={styles.heroStatsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Active</Text>
              <Text style={styles.statValue}>{counts.active}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Due</Text>
              <Text style={styles.statValue}>{counts.due}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Matured</Text>
              <Text style={styles.statValue}>{counts.matured}</Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <View style={styles.filterRow}>
          {filters.map((filter) => {
            const selected = activeFilter === filter.value;
            return (
              <Pressable
                key={filter.value}
                style={[styles.filterChip, selected && styles.filterChipActive]}
                onPress={() => setActiveFilter(filter.value)}
              >
                <Text style={[styles.filterText, selected && styles.filterTextActive]}>{filter.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Plans</Text>
            <Pressable onPress={() => navigation.navigate('SavingsCreateScreen')}>
              <Text style={styles.linkText}>Open New</Text>
            </Pressable>
          </View>
          {plans.length ? (
            plans.map((plan) => {
              const palette = statusColors(String(plan?.status ?? ''), colors, isDark);
              const progressPercent = Math.max(0, Math.min(100, Math.round(Number(plan?.progress ?? 0) * 100)));
              return (
                <Pressable
                  key={String(plan?.reference ?? plan?.id ?? Math.random())}
                  style={styles.planCard}
                  onPress={() =>
                    navigation.navigate('SavingsDetailsScreen', {
                      id: String(plan?.reference ?? plan?.id ?? ''),
                      plan,
                    })
                  }
                >
                  <View style={styles.planHeader}>
                    <View style={styles.planCopy}>
                      <Text style={styles.planTitle}>{String(plan?.plan_name ?? 'Savings Plan')}</Text>
                      <Text style={styles.planSubtitle}>{String(plan?.partner_name ?? 'Partner Bank')}</Text>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: palette.bg }]}>
                      <Text style={[styles.statusText, { color: palette.text }]}>
                        {String(plan?.status_text ?? 'Active')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.planMetricRow}>
                    <Text style={styles.planMetricLabel}>Monthly deposit</Text>
                    <Text style={styles.planMetricValue}>
                      {formatCurrencyAmount(Number(plan?.monthly_amount_bdt ?? 0), 'BDT' as any)}
                    </Text>
                  </View>
                  <View style={styles.planMetricRow}>
                    <Text style={styles.planMetricLabel}>Wallet debit</Text>
                    <Text style={styles.planMetricValue}>
                      {formatCurrencyAmount(Number(plan?.monthly_amount_wallet ?? 0), String(plan?.wallet_currency ?? activeCurrency).toUpperCase() as any)}
                    </Text>
                  </View>
                  <View style={styles.planMetricRow}>
                    <Text style={styles.planMetricLabel}>Next debit</Text>
                    <Text style={styles.planMetricValue}>{formatDate(plan?.next_debit_at ?? plan?.next_debit)}</Text>
                  </View>

                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
                  </View>
                  <Text style={styles.progressCaption}>
                    {Number(plan?.installments_paid ?? 0)} of {Number(plan?.tenure_months ?? 0)} installments completed
                  </Text>
                </Pressable>
              );
            })
          ) : (
            <Text style={styles.helperText}>
              {isLoading ? 'Loading savings plans...' : 'No savings plans found for this filter.'}
            </Text>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          {activities.length ? (
            activities.slice(0, 8).map((event) => (
              <View key={String(event?.id ?? Math.random())} style={styles.activityRow}>
                <View style={styles.activityIconWrap}>
                  <AppIcon ionicon="receipt-outline" size={16} color={colors.primary} />
                </View>
                <View style={styles.activityBody}>
                  <Text style={styles.activityTitle}>{String(event?.title ?? 'Savings update')}</Text>
                  <Text style={styles.activityDescription}>{String(event?.description ?? '')}</Text>
                  <Text style={styles.activityMeta}>{String(event?.occurred_at_diff ?? formatDate(event?.occurred_at))}</Text>
                </View>
                {event?.wallet_amount ? (
                  <Text style={styles.activityAmount}>
                    {formatCurrencyAmount(Number(event.wallet_amount), String(event?.wallet_currency ?? activeCurrency).toUpperCase() as any)}
                  </Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.helperText}>
              {isLoading ? 'Loading savings activity...' : 'No savings activity recorded yet.'}
            </Text>
          )}
        </Card>

        <Button label="Open New DPS" onPress={() => navigation.navigate('SavingsCreateScreen')} />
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
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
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
      color: 'rgba(255,255,255,0.84)',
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
      color: 'rgba(255,255,255,0.86)',
    },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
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
    statBox: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    statLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    statValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.white,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 18,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    filterChip: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.body,
    },
    filterTextActive: {
      color: colors.white,
    },
    sectionHeader: {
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
    linkText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    planCard: {
      borderRadius: radius.l,
      padding: spacing.m,
      marginBottom: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surface,
    },
    planHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    planCopy: {
      flex: 1,
    },
    planTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    planSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    statusPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    planMetricRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: 4,
    },
    planMetricLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    planMetricValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
    progressTrack: {
      marginTop: spacing.s,
      height: 8,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.border : colors.surfaceAlt,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    progressCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    activityRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    activityIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activityBody: {
      flex: 1,
    },
    activityTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    activityDescription: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 17,
    },
    activityMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    activityAmount: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
  });
