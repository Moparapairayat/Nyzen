import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, EmptyState, ListItem, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import {
  InvestmentProduct,
  normalizeInvestmentActivity,
  normalizeInvestmentPosition,
  normalizeInvestmentProduct,
  formatShortDate,
} from './helpers';

export function InvestmentScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const dashboardQuery = useQuery({
    queryKey: ['investment-dashboard'],
    queryFn: () => userService.getInvestmentPlans(),
  });

  const payload = dashboardQuery.data ?? {};
  const summary = payload.summary ?? {};
  const eligibility = payload.eligibility ?? {};
  const products = Array.isArray(payload.products) ? payload.products.map(normalizeInvestmentProduct) : [];
  const positions = Array.isArray(payload.active_investments)
    ? payload.active_investments.map(normalizeInvestmentPosition)
    : [];
  const recentActivity = Array.isArray(payload.recent_activity)
    ? payload.recent_activity.map(normalizeInvestmentActivity)
    : [];
  const errorText = dashboardQuery.isError
    ? extractApiErrorMessage(dashboardQuery.error, 'Failed to load investment dashboard.')
    : null;

  const totalInvested = Number(summary.total_invested_wallet ?? 0);
  const expectedValue = Number(summary.expected_portfolio_value_wallet ?? 0);
  const profitPaid = Number(summary.profit_paid_wallet ?? 0);
  const nextUpdateAt = formatShortDate(summary.next_update_at);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Investment"
        subtitle="Managed portfolios with scheduled returns"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>Portfolio Value</Text>
              <Text style={styles.heroValue}>{formatCurrencyAmount(expectedValue, activeCurrency)}</Text>
              <Text style={styles.heroSubtitle}>
                Invested {formatCurrencyAmount(totalInvested, activeCurrency)} across {Number(summary.active_count ?? 0)} active positions
              </Text>
            </View>
            <Pressable style={styles.heroAction} onPress={() => navigation.navigate('InvestmentOverviewScreen')}>
              <AppIcon ionicon="stats-chart-outline" size={18} color={colors.white} />
            </Pressable>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Profit Paid</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(profitPaid, activeCurrency)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Next Update</Text>
              <Text style={styles.heroStatValue}>{nextUpdateAt}</Text>
            </View>
          </View>
        </LinearGradient>

        {dashboardQuery.isLoading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Syncing investment portfolio...</Text>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {!Boolean(eligibility.eligible ?? true) ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningHeader}>
              <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.warningTitle}>Investment access is locked</Text>
            </View>
            <Text style={styles.warningText}>{String(eligibility.reason ?? 'Complete the required checks to unlock investment products.')}</Text>
            {Array.isArray(eligibility.missing_fields) && eligibility.missing_fields.length ? (
              <View style={styles.missingWrap}>
                {eligibility.missing_fields.map((item: string) => (
                  <View key={item} style={styles.missingPill}>
                    <Text style={styles.missingPillText}>{item.replace(/_/g, ' ')}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={styles.warningActions}>
              <Button label="Complete Main KYC" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('KycScreen')} />
              <Button label="Update Profile" size="sm" fullWidth={false} onPress={() => navigation.navigate('ProfileEditScreen')} />
            </View>
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Available Products</Text>
          </View>
          {products.map((product: InvestmentProduct) => (
            <View key={product.id} style={styles.productCard}>
              <View style={styles.productHeader}>
                <View style={styles.productBadge}>
                  <Text style={styles.productBadgeText}>{product.badge || product.riskLevel}</Text>
                </View>
                <Text style={styles.productRate}>{product.expectedApy.toFixed(2)}% APY</Text>
              </View>
              <Text style={styles.productTitle}>{product.title}</Text>
              <Text style={styles.productSubtitle}>{product.subtitle || product.description}</Text>
              <View style={styles.productMetaRow}>
                <View style={styles.productMetaBox}>
                  <Text style={styles.productMetaLabel}>Tenure</Text>
                  <Text style={styles.productMetaValue}>{product.tenureMonths} months</Text>
                </View>
                <View style={styles.productMetaBox}>
                  <Text style={styles.productMetaLabel}>Minimum</Text>
                  <Text style={styles.productMetaValue}>{formatCurrencyAmount(product.minAmountBdt, 'BDT' as any)}</Text>
                </View>
              </View>
              <Text style={styles.productFootnote}>{product.payoutFrequencyLabel}</Text>
              <Button
                label="Invest Now"
                size="sm"
                onPress={() => navigation.navigate('InvestmentReviewScreen', { product })}
                disabled={!product.isEligible}
              />
            </View>
          ))}
        </Card>

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Active Investments</Text>
            <Button label="Portfolio" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('InvestmentOverviewScreen')} />
          </View>
          {!positions.length ? (
            <EmptyState
              title="No active investments yet"
              subtitle="Your subscribed portfolios will appear here once activated."
            />
          ) : (
            positions.map((position) => (
              <Pressable key={position.reference} style={styles.positionCard} onPress={() => navigation.navigate('InvestmentDetailsScreen', { reference: position.reference })}>
                <View style={styles.positionHeader}>
                  <View style={styles.positionCopy}>
                    <Text style={styles.positionTitle}>{position.title}</Text>
                    <Text style={styles.positionSubtitle}>{position.payoutFrequencyLabel}</Text>
                  </View>
                  <View style={styles.positionStatus}>
                    <Text style={styles.positionStatusText}>{position.statusText}</Text>
                  </View>
                </View>
                <View style={styles.positionStats}>
                  <View style={styles.positionStat}>
                    <Text style={styles.positionStatLabel}>Principal</Text>
                    <Text style={styles.positionStatValue}>{formatCurrencyAmount(position.principalBdt, 'BDT' as any)}</Text>
                  </View>
                  <View style={styles.positionStat}>
                    <Text style={styles.positionStatLabel}>Projected Value</Text>
                    <Text style={styles.positionStatValue}>{formatCurrencyAmount(position.displayEstimatedTotalValue, position.displayEstimatedTotalValueCurrency as any)}</Text>
                  </View>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(4, Math.min(100, position.progressPercent))}%` }]} />
                </View>
                <Text style={styles.positionFootnote}>
                  Next event {formatShortDate(position.nextPayoutAt ?? position.maturityAt)}
                </Text>
              </Pressable>
            ))
          )}
        </Card>

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <Button label="History" variant="secondary" size="sm" fullWidth={false} onPress={() => navigation.navigate('InvestmentHistoryScreen')} />
          </View>
          {!recentActivity.length ? (
            <EmptyState title="No activity yet" subtitle="Subscription, profit payout, and maturity updates will appear here." />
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
    heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    heroAction: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.35)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroLabel: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.82)' },
    heroValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 22, color: colors.white },
    heroSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.88)' },
    heroStats: { flexDirection: 'row', alignItems: 'stretch', marginTop: spacing.m, gap: spacing.s },
    heroStat: { flex: 1 },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.75)' },
    heroStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 14, color: colors.white },
    heroDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.22)' },
    loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    warningCard: {
      borderColor: isDark ? 'rgba(245,158,11,0.22)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
    },
    warningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    warningTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    warningText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    missingWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.s },
    missingPill: { paddingHorizontal: spacing.s, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt },
    missingPillText: { fontFamily: fonts.bold, fontSize: 11, color: colors.body },
    warningActions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    productCard: {
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.white,
      marginBottom: spacing.s,
    },
    productHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    productBadge: { paddingHorizontal: spacing.s, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.primarySoft },
    productBadgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
    productRate: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    productTitle: { marginTop: spacing.s, fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    productSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    productMetaRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m, marginBottom: spacing.s },
    productMetaBox: { flex: 1, borderRadius: 14, padding: spacing.s, backgroundColor: colors.surfaceAlt },
    productMetaLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    productMetaValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    productFootnote: { marginBottom: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    positionCard: { borderWidth: 1, borderColor: colors.borderLight, borderRadius: 18, padding: spacing.m, marginBottom: spacing.s },
    positionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s },
    positionCopy: { flex: 1 },
    positionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    positionSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    positionStatus: { paddingHorizontal: spacing.s, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.primarySoft },
    positionStatusText: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
    positionStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    positionStat: { flex: 1 },
    positionStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    positionStatValue: { marginTop: spacing.xs, fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    progressTrack: { height: 8, borderRadius: 999, backgroundColor: colors.borderLight, overflow: 'hidden', marginTop: spacing.m },
    progressFill: { height: '100%', borderRadius: 999, backgroundColor: colors.primary },
    positionFootnote: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
  });
