import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import {
  Button,
  Card,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Partner = {
  id: string;
  name: string;
  badge: string;
  rate: string;
  subtitle?: string;
};

type Plan = {
  id: string;
  title: string;
  partner: string;
  monthly: number;
  months: number;
  progress: number;
  nextDebit: string;
  accountNumber: string;
  status: string;
  isDue: boolean;
};

export function SavingsScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [activePlans, setActivePlans] = useState<Plan[]>([]);
  const [eligibility, setEligibility] = useState<{
    eligible: boolean;
    reason?: string;
  }>({
    eligible: true,
  });
  const [summary, setSummary] = useState<{
    total_saved: number;
    next_debit: string | null;
    expected_return: number;
  }>({
    total_saved: 0,
    next_debit: null,
    expected_return: 0,
  });

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getSavingsCatalog();
        if (!mounted) return;

        const apiPartners = Array.isArray(response?.partners)
          ? response.partners.map((item: any) => ({
              id: String(item.id ?? ''),
              name: String(item.name ?? 'Partner Bank'),
              badge: String(item.badge ?? 'Bank partner'),
              rate: String(item.rate ?? `${Number(item.best_rate ?? 0).toFixed(2)}% p.a.`),
              subtitle: String(item.description ?? item.subtitle ?? ''),
            }))
          : [];
        const apiPlans = Array.isArray(response?.active_plans)
          ? response.active_plans.map((item: any) => ({
              id: String(item.reference ?? item.plan_id ?? item.transaction_id ?? item.id ?? ''),
              title: String(item.plan_name ?? 'DPS Plan'),
              partner: String(item.partner_name ?? 'Partner Bank'),
              monthly: Number(item.monthly_amount_wallet ?? item.monthly_amount_bdt ?? item.monthly_amount ?? item.amount ?? 0),
              months: Number(item.tenure_months ?? 12),
              progress: Number(item.progress ?? 0),
              nextDebit: String(item.next_debit ?? item.next_debit_at ?? '-'),
              accountNumber: String(item.masked_account_number ?? item.account_number ?? item.reference ?? '-'),
              status: String(item.status_text ?? item.status ?? 'Active'),
              isDue: Boolean(item.due_state?.is_due ?? false),
            }))
          : [];

        setPartners(apiPartners);
        setActivePlans(apiPlans);
        setEligibility({
          eligible: Boolean(response?.eligibility?.eligible ?? true),
          reason: String(response?.eligibility?.reason ?? ''),
        });
        setSummary({
          total_saved: Number(
            response?.summary?.total_saved_wallet ??
              response?.summary?.total_saved ??
              0,
          ),
          next_debit: response?.summary?.next_debit
            ? String(response.summary.next_debit)
            : null,
          expected_return: Number(response?.summary?.expected_return ?? 0),
        });
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Savings sync failed.',
        );
        setPartners([]);
        setActivePlans([]);
        setSummary({
          total_saved: 0,
          next_debit: null,
          expected_return: 0,
        });
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const nextDebitLabel = useMemo(() => {
    if (!summary.next_debit) return '-';
    const parsed = new Date(summary.next_debit);
    if (Number.isNaN(parsed.getTime())) return summary.next_debit;
    return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }, [summary.next_debit]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={gradients.brand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>DPS Savings</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(summary.total_saved, activeCurrency)}
              </Text>
              <Text style={styles.heroSubtitle}>
                Total saved across {activePlans.length} plans
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="lock-closed-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>
                {isLoading ? 'Syncing' : 'Bank Partnered'}
              </Text>
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Next debit</Text>
              <Text style={styles.heroStatValue}>{nextDebitLabel}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Expected return</Text>
              <Text style={styles.heroStatValue}>{summary.expected_return.toFixed(1)}%</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Auto-pay</Text>
              <Text style={styles.heroStatValue}>Enabled</Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}
        {!eligibility.eligible && eligibility.reason ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{eligibility.reason}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.quickRow}>
            <Pressable
              style={styles.quickAction}
              onPress={() => navigation.navigate('SavingsCreateScreen')}
            >
              <AppIcon ionicon="add-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>Open DPS</Text>
            </Pressable>
            <Pressable
              style={styles.quickAction}
              onPress={() => navigation.navigate('SavingsHistoryScreen')}
            >
              <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>History</Text>
            </Pressable>
            <Pressable
              style={styles.quickAction}
              onPress={() => navigation.navigate('SavingsCalculatorScreen')}
            >
              <AppIcon ionicon="calculator-outline" size={18} color={colors.primary} />
              <Text style={styles.quickLabel}>Calculator</Text>
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Banking Partners</Text>
          {partners.length ? (
            partners.map((partner) => (
              <View key={partner.id} style={styles.partnerRow}>
                <View style={styles.iconBubble}>
                  <AppIcon ionicon="business-outline" size={18} color={colors.primary} />
                </View>
                <View style={styles.partnerBody}>
                  <Text style={styles.partnerTitle}>{partner.name}</Text>
                  <Text style={styles.partnerSubtitle}>{partner.subtitle || partner.badge}</Text>
                </View>
                <Text style={styles.partnerRate}>{partner.rate}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading approved savings partners...' : 'No savings partners are available right now.'}
            </Text>
          )}
          <Button
            label="View Partner Policies"
            variant="secondary"
            onPress={() => navigation.navigate('SavingsPoliciesScreen')}
          />
        </Card>

        <Card>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Active DPS Plans</Text>
            <Pressable onPress={() => navigation.navigate('SavingsHistoryScreen')}>
              <Text style={styles.link}>View all</Text>
            </Pressable>
          </View>
          {activePlans.length ? (
            activePlans.map((plan) => (
              <Pressable
                key={plan.id}
                style={styles.planCard}
                onPress={() => navigation.navigate('SavingsDetailsScreen', { plan })}
              >
                <View style={styles.planHeader}>
                  <View>
                    <Text style={styles.planTitle}>{plan.title}</Text>
                    <Text style={styles.planSubtitle}>{plan.partner}</Text>
                  </View>
                  <Text style={styles.planAmount}>
                    {formatCurrencyAmount(plan.monthly, activeCurrency)}/mo
                  </Text>
                </View>
                <View style={styles.planProgressTrack}>
                  <View
                    style={[styles.planProgressFill, { width: `${Math.round(plan.progress * 100)}%` }]}
                  />
                </View>
                <View style={styles.planFooter}>
                  <Text style={styles.planMeta}>{plan.months} months</Text>
                  <Text style={styles.planMeta}>{plan.status}</Text>
                  <Text style={styles.planMeta}>{plan.isDue ? 'Due now' : `Next: ${plan.nextDebit}`}</Text>
                </View>
              </Pressable>
            ))
          ) : (
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading active DPS plans...' : 'You do not have an active DPS plan yet.'}
            </Text>
          )}
          <Button
            label="Open New DPS"
            onPress={() => navigation.navigate('SavingsCreateScreen')}
            disabled={!eligibility.eligible}
          />
        </Card>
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
    heroStats: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    heroStat: {
      flex: 1,
      alignItems: 'center',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    heroStatValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    heroDivider: {
      width: 1,
      height: 24,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    errorCard: {
      marginBottom: spacing.m,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
      marginBottom: spacing.s,
    },
    sectionHeaderRow: {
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
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    quickLabel: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    partnerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    iconBubble: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    partnerBody: {
      flex: 1,
    },
    partnerTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    partnerSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    partnerRate: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    planCard: {
      borderRadius: radius.l,
      padding: spacing.m,
      marginBottom: spacing.s,
      backgroundColor: isDark ? colors.surface : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    planHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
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
    planAmount: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    planProgressTrack: {
      height: 8,
      borderRadius: 999,
      backgroundColor: isDark ? colors.border : colors.surfaceAlt,
      overflow: 'hidden',
    },
    planProgressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    planFooter: {
      marginTop: spacing.s,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    planMeta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
  });
