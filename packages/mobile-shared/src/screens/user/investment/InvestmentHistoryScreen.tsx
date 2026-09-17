import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, EmptyState, TopBar, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { formatDateTime, normalizeInvestmentActivity } from './helpers';

const filters = ['All', 'Deposits', 'Returns', 'Maturity', 'Exits', 'Cancellations'] as const;

export function InvestmentHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const [activeFilter, setActiveFilter] = useState<(typeof filters)[number]>('All');

  const historyQuery = useQuery({
    queryKey: ['investment-history'],
    queryFn: () => userService.getInvestmentHistory(),
  });

  const payload = historyQuery.data ?? {};
  const summary = payload.summary ?? {};
  const activities = Array.isArray(payload.activities)
    ? payload.activities.map(normalizeInvestmentActivity)
    : [];
  const filteredItems =
    activeFilter === 'All'
      ? activities
      : activities.filter((item) => item.bucket === activeFilter);
  const errorText = historyQuery.isError
    ? extractApiErrorMessage(historyQuery.error, 'Failed to load investment history.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Investment History" subtitle="Track subscriptions, payouts, and maturity releases" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroLabel}>Portfolio Activity</Text>
          <Text style={styles.heroValue}>{formatCurrencyAmount(Number(summary.total_invested_wallet ?? 0), activeCurrency)}</Text>
          <Text style={styles.heroSubtitle}>Tracked invested volume with activation, payouts, exits, cancellations, and maturity events.</Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Active</Text>
              <Text style={styles.heroStatValue}>{Number(summary.active_count ?? 0)}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Exited</Text>
              <Text style={styles.heroStatValue}>{Number(summary.redeemed_count ?? 0) + Number(summary.cancelled_count ?? 0)}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Profit Paid</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(Number(summary.profit_paid_wallet ?? 0), activeCurrency)}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Filter Activity</Text>
          <View style={styles.chipRow}>
            {filters.map((filter) => (
              <Chip key={filter} label={filter} selected={activeFilter === filter} onPress={() => setActiveFilter(filter)} />
            ))}
          </View>
        </Card>

        {historyQuery.isLoading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Loading investment activity...</Text>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Activity Feed</Text>
            <Button label="Portfolio" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('InvestmentOverviewScreen')} />
          </View>
          {!historyQuery.isLoading && !filteredItems.length ? (
            <EmptyState title="No investment activity yet" subtitle="Subscription, payout, and maturity events will appear here once you start investing." />
          ) : null}
          {filteredItems.map((item) => {
            const isPositive = item.bucket === 'Returns' || item.bucket === 'Maturity' || item.bucket === 'Exits' || item.bucket === 'Cancellations';
            const targetReference = item.investmentReference || item.reference;
            return (
              <Pressable
                key={`${item.id}-${item.reference}`}
                style={styles.activityCard}
                onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: targetReference })}
              >
                <View style={styles.activityHeader}>
                  <View style={styles.activityCopy}>
                    <Text style={styles.activityTitle}>{item.title}</Text>
                    <Text style={styles.activitySubtitle}>{item.investmentTitle || item.subtitle || 'Portfolio update'}</Text>
                  </View>
                  <View style={[styles.bucketPill, isPositive ? styles.bucketPillPositive : styles.bucketPillNeutral]}>
                    <Text style={[styles.bucketPillText, isPositive ? styles.bucketPillTextPositive : null]}>{item.bucket}</Text>
                  </View>
                </View>
                <View style={styles.activityMetaRow}>
                  <Text style={styles.activityMeta}>{formatDateTime(item.occurredAt)}</Text>
                  <Text style={[styles.amountText, isPositive ? styles.amountPositive : styles.amountNegative]}>
                    {formatCurrencyAmount(item.displayAmount, item.displayCurrency as any)}
                  </Text>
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
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: 0.4 },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 22, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.86)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStatBox: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 13, color: colors.white },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    activityCard: {
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      marginBottom: spacing.s,
    },
    activityHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    activityCopy: { flex: 1 },
    activityTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    activitySubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    bucketPill: { borderRadius: 999, paddingHorizontal: spacing.s, paddingVertical: 6, borderWidth: 1 },
    bucketPillNeutral: { backgroundColor: colors.surfaceAlt, borderColor: colors.borderLight },
    bucketPillPositive: { backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : 'rgba(22,163,74,0.1)', borderColor: isDark ? 'rgba(34,197,94,0.26)' : 'rgba(22,163,74,0.18)' },
    bucketPillText: { fontFamily: fonts.bold, fontSize: 10, color: colors.body },
    bucketPillTextPositive: { color: colors.success },
    activityMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s, marginTop: spacing.m },
    activityMeta: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    amountText: { fontFamily: fonts.bold, fontSize: 13 },
    amountPositive: { color: colors.success },
    amountNegative: { color: colors.primary },
  });
