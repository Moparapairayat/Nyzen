import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, EmptyState, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { formatShortDate, normalizeInvestmentActivity, normalizeInvestmentPosition } from './helpers';

export function InvestmentOverviewScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const overviewQuery = useQuery({
    queryKey: ['investment-overview'],
    queryFn: () => userService.getInvestmentOverview(),
  });

  const payload = overviewQuery.data ?? {};
  const summary = payload.summary ?? {};
  const holdings = Array.isArray(payload.holdings) ? payload.holdings.map(normalizeInvestmentPosition) : [];
  const recentActivity = Array.isArray(payload.recent_activity)
    ? payload.recent_activity.map(normalizeInvestmentActivity)
    : [];
  const errorText = overviewQuery.isError
    ? extractApiErrorMessage(overviewQuery.error, 'Failed to load portfolio overview.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Portfolio Overview" subtitle="Track active holdings and scheduled returns" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroLabel}>Projected Portfolio Value</Text>
          <Text style={styles.heroValue}>{formatCurrencyAmount(Number(summary.expected_portfolio_value_wallet ?? 0), activeCurrency)}</Text>
          <Text style={styles.heroSubtitle}>
            Active principal {formatCurrencyAmount(Number(summary.active_principal_wallet ?? 0), activeCurrency)}
          </Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Active</Text>
              <Text style={styles.heroStatValue}>{Number(summary.active_count ?? 0)}</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Matured</Text>
              <Text style={styles.heroStatValue}>{Number(summary.matured_count ?? 0)}</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Profit Paid</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(Number(summary.profit_paid_wallet ?? 0), activeCurrency)}</Text>
            </View>
          </View>
        </LinearGradient>

        {overviewQuery.isLoading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Preparing portfolio overview...</Text>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Holdings</Text>
          {!holdings.length ? (
            <EmptyState title="No holdings yet" subtitle="Your active investment products will appear here after subscription." />
          ) : (
            holdings.map((item) => (
              <Pressable key={item.reference} style={styles.holdingCard} onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: item.reference })}>
                <View style={styles.holdingHeader}>
                  <View style={styles.holdingCopy}>
                    <Text style={styles.holdingTitle}>{item.title}</Text>
                    <Text style={styles.holdingSubtitle}>{item.statusText} - {item.payoutFrequencyLabel}</Text>
                  </View>
                  <Text style={styles.holdingAmount}>{formatCurrencyAmount(item.displayEstimatedTotalValue, item.displayEstimatedTotalValueCurrency as any)}</Text>
                </View>
                <View style={styles.holdingMetaRow}>
                  <Text style={styles.holdingMeta}>Principal {formatCurrencyAmount(item.principalBdt, 'BDT' as any)}</Text>
                  <Text style={styles.holdingMeta}>Next {formatShortDate(item.nextPayoutAt ?? item.maturityAt)}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(4, Math.min(100, item.progressPercent))}%` }]} />
                </View>
              </Pressable>
            ))
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recent Portfolio Activity</Text>
          {!recentActivity.length ? (
            <EmptyState title="No recent updates" subtitle="Profit payouts and maturity releases will appear here." />
          ) : (
            recentActivity.map((item) => (
              <ListItem
                key={`${item.id}-${item.reference}`}
                title={item.title}
                subtitle={`${item.subtitle} - ${item.occurredAtDiff ?? 'Recent'}`}
                right={formatCurrencyAmount(item.displayAmount, item.displayCurrency as any)}
              />
            ))
          )}
        </Card>

        <View style={styles.actionRow}>
          <Button label="Invest More" onPress={() => navigation.navigate('InvestmentScreen')} />
          <Button label="History" variant="secondary" onPress={() => navigation.navigate('InvestmentHistoryScreen')} />
        </View>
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
    heroLabel: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.82)' },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.88)' },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStat: { flex: 1, borderRadius: 16, padding: spacing.s, backgroundColor: 'rgba(255,255,255,0.14)' },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.75)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 14, color: colors.white },
    loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    holdingCard: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: 18, padding: spacing.m, marginBottom: spacing.s, backgroundColor: isDark ? colors.surface : colors.white },
    holdingHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s },
    holdingCopy: { flex: 1 },
    holdingTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    holdingSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    holdingAmount: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    holdingMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.s, marginTop: spacing.m },
    holdingMeta: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    progressTrack: { height: 8, borderRadius: 999, backgroundColor: colors.borderLight, overflow: 'hidden', marginTop: spacing.s },
    progressFill: { height: '100%', borderRadius: 999, backgroundColor: colors.primary },
    actionRow: { gap: spacing.s },
  });
