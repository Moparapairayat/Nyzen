import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  TopBar,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString();
};

const statusTone = (status: string) => {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'matured') return 'success';
  if (normalized === 'payment_due' || normalized === 'paused') return 'warning';
  return 'primary';
};

export function SavingsDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [plan, setPlan] = useState<any>(route.params?.plan ?? null);

  useEffect(() => {
    const planId = String(
      route.params?.id ?? route.params?.reference ?? route.params?.plan?.reference ?? route.params?.plan?.id ?? '',
    ).trim();
    if (!planId) {
      setErrorText('Savings plan reference is missing.');
      setIsLoading(false);
      return;
    }

    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const response = await userService.getSavingsDetails(planId);
        if (!mounted) return;
        if (response?.savings_plan && typeof response.savings_plan === 'object') {
          setPlan(response.savings_plan);
        }
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Unable to sync full plan details.',
        );
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [route.params?.id, route.params?.plan?.id, route.params?.plan?.reference, route.params?.reference]);

  const walletCurrency = String(plan?.wallet_currency ?? activeCurrency).toUpperCase();
  const status = String(plan?.status ?? 'active').trim().toLowerCase();
  const tone = statusTone(status);
  const dueState = plan?.due_state ?? {};
  const canPayDue = Boolean(plan?.can_pay_due);
  const progressPercent = Math.max(0, Math.min(100, Math.round(Number(plan?.progress ?? 0) * 100)));
  const heroAmount =
    status === 'matured'
      ? Number(plan?.estimated_maturity_wallet ?? 0)
      : Number(plan?.monthly_amount_wallet ?? 0);
  const heroAmountLabel = status === 'matured' ? 'Maturity Value' : 'Monthly Contribution';
  const timeline: any[] = Array.isArray(plan?.timeline) ? plan.timeline : [];
  const events: any[] = Array.isArray(plan?.events) ? plan.events : [];

  const statusColor =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : colors.primary;

  const overviewRows = [
    { label: 'Plan reference', value: String(plan?.reference ?? '-') },
    { label: 'DPS account', value: String(plan?.masked_account_number ?? plan?.account_number ?? '-') },
    { label: 'Partner', value: String(plan?.partner_name ?? '-') },
    { label: 'Annual rate', value: `${Number(plan?.annual_rate ?? 0).toFixed(2)}% p.a.` },
    { label: 'Tenure', value: `${Number(plan?.tenure_months ?? 0)} months` },
    { label: 'Start date', value: formatDate(plan?.start_date ?? plan?.started_at) },
    { label: 'Next debit', value: formatDate(plan?.next_debit ?? plan?.next_debit_at) },
    { label: 'Maturity date', value: formatDate(plan?.maturity_at) },
    { label: 'Auto-pay', value: plan?.auto_pay ? 'Enabled' : 'Manual' },
  ];

  const summaryRows = [
    { label: 'Monthly deposit', value: formatCurrencyAmount(Number(plan?.monthly_amount_bdt ?? 0), 'BDT' as any) },
    { label: 'Wallet debit', value: formatCurrencyAmount(Number(plan?.monthly_amount_wallet ?? 0), walletCurrency as any) },
    { label: 'Total contributed', value: formatCurrencyAmount(Number(plan?.total_contributed_bdt ?? 0), 'BDT' as any) },
    { label: 'Estimated maturity', value: formatCurrencyAmount(Number(plan?.estimated_maturity_bdt ?? 0), 'BDT' as any) },
  ];

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="DPS Plan"
        subtitle="Plan details"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroLabel}>{heroAmountLabel}</Text>
              <Text style={styles.heroValue}>{formatCurrencyAmount(heroAmount, walletCurrency as any)}</Text>
              <Text style={styles.heroSubtitle}>{String(plan?.plan_name ?? 'Savings Plan')}</Text>
            </View>
            <View style={[styles.statusChip, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
              <View style={[styles.statusDot, { backgroundColor: tone === 'success' ? '#D1FAE5' : tone === 'warning' ? '#FEF3C7' : '#DBEAFE' }]} />
              <Text style={styles.statusChipText}>{String(plan?.status_text ?? 'Active')}</Text>
            </View>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Installments Paid</Text>
              <Text style={styles.heroStatValue}>{Number(plan?.installments_paid ?? 0)}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Remaining</Text>
              <Text style={styles.heroStatValue}>{Number(plan?.installments_remaining ?? 0)}</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
          </View>
          <Text style={styles.progressCaption}>{progressPercent}% of the plan completed</Text>
        </LinearGradient>

        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {!plan && !isLoading ? (
          <Card>
            <Text style={styles.helperText}>Savings plan details are unavailable right now.</Text>
            <View style={styles.actionRow}>
              <Button label="Back to Savings" onPress={() => navigation.navigate('SavingsScreen')} />
              <Button label="View History" variant="secondary" onPress={() => navigation.navigate('SavingsHistoryScreen')} />
            </View>
          </Card>
        ) : null}

        {plan && canPayDue ? (
          <Card>
            <View style={styles.dueHeader}>
              <View style={[styles.dueIconWrap, { backgroundColor: isDark ? 'rgba(234,179,8,0.18)' : 'rgba(234,179,8,0.12)' }]}>
                <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
              </View>
              <View style={styles.dueCopy}>
                <Text style={styles.sectionTitle}>Installment Due</Text>
                <Text style={styles.helperText}>{String(dueState?.reason ?? 'A due installment is waiting for payment.')}</Text>
              </View>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Due contribution</Text>
              <Text style={styles.detailValue}>{formatCurrencyAmount(Number(dueState?.amount_bdt ?? 0), 'BDT' as any)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Wallet debit</Text>
              <Text style={styles.detailValue}>{formatCurrencyAmount(Number(dueState?.source_amount ?? 0), String(dueState?.source_currency ?? walletCurrency).toUpperCase() as any)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Grace expires</Text>
              <Text style={styles.detailValue}>{formatDate(dueState?.grace_expires_at)}</Text>
            </View>
            <View style={styles.actionRow}>
              <Button
                label="Pay Due Installment"
                onPress={() =>
                  navigation.navigate('SavingsReviewScreen', {
                    mode: 'due',
                    reference: String(plan?.reference ?? ''),
                    currency: walletCurrency,
                    plan: {
                      reference: plan?.reference,
                      title: plan?.plan_name,
                      partner: plan?.partner_name,
                    },
                  })
                }
              />
              <Button label="Add Money" variant="secondary" onPress={() => navigation.navigate('AddMoneyScreen')} />
            </View>
          </Card>
        ) : null}

        {plan ? (
          <>
            <Card>
              <Text style={styles.sectionTitle}>Plan Overview</Text>
              {overviewRows.map((item) => (
                <View key={item.label} style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{item.label}</Text>
                  <Text style={styles.detailValue}>{item.value}</Text>
                </View>
              ))}
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Savings Summary</Text>
              {summaryRows.map((item) => (
                <View key={item.label} style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{item.label}</Text>
                  <Text style={styles.detailValue}>{item.value}</Text>
                </View>
              ))}
            </Card>

            <Card>
              <Text style={styles.sectionTitle}>Lifecycle Timeline</Text>
              {timeline.length ? (
                timeline.map((item: any, index: number) => {
                  const state = String(item?.state ?? 'todo').trim().toLowerCase();
                  const itemColor =
                    state === 'done' ? colors.success : state === 'failed' ? colors.warning : state === 'active' ? colors.primary : colors.muted;
                  return (
                    <View key={`${item?.code ?? index}`} style={styles.timelineRow}>
                      <View style={styles.timelineRail}>
                        <View style={[styles.timelineDot, { backgroundColor: itemColor }]} />
                        {index < timeline.length - 1 ? <View style={styles.timelineLine} /> : null}
                      </View>
                      <View style={styles.timelineBody}>
                        <Text style={styles.timelineTitle}>{String(item?.label ?? 'Step')}</Text>
                        <Text style={styles.timelineDescription}>{String(item?.description ?? '')}</Text>
                        <Text style={styles.timelineAt}>{formatDate(item?.at)}</Text>
                      </View>
                    </View>
                  );
                })
              ) : (
                <Text style={styles.helperText}>Lifecycle events will appear here as the plan progresses.</Text>
              )}
            </Card>

            <Card>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Recent Activity</Text>
                <Pressable onPress={() => navigation.navigate('SavingsHistoryScreen')}>
                  <Text style={styles.linkText}>Full History</Text>
                </Pressable>
              </View>
              {events.length ? (
                events.slice(0, 6).map((event: any) => (
                  <View key={String(event?.id ?? event?.related_reference ?? Math.random())} style={styles.eventRow}>
                    <View style={styles.eventIconWrap}>
                      <AppIcon ionicon="receipt-outline" size={16} color={statusColor} />
                    </View>
                    <View style={styles.eventBody}>
                      <Text style={styles.eventTitle}>{String(event?.title ?? 'Savings update')}</Text>
                      <Text style={styles.eventDescription}>{String(event?.description ?? '')}</Text>
                      <Text style={styles.eventMeta}>{String(event?.occurred_at_diff ?? formatDate(event?.occurred_at))}</Text>
                    </View>
                    {event?.wallet_amount ? (
                      <Text style={styles.eventAmount}>
                        {formatCurrencyAmount(Number(event.wallet_amount), String(event?.wallet_currency ?? walletCurrency).toUpperCase() as any)}
                      </Text>
                    ) : null}
                  </View>
                ))
              ) : (
                <Text style={styles.helperText}>
                  {isLoading ? 'Loading savings activity...' : 'No recorded savings events yet.'}
                </Text>
              )}
            </Card>
          </>
        ) : null}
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
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroCopy: {
      flex: 1,
      minWidth: 0,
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
      color: 'rgba(255,255,255,0.88)',
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    statusChipText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroStatsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    heroStatBox: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.8)',
    },
    heroStatValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.white,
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
    progressCaption: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.84)',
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
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 18,
    },
    dueHeader: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    dueIconWrap: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dueCopy: {
      flex: 1,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    detailLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    detailValue: {
      flexShrink: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
    actionRow: {
      gap: spacing.s,
      marginTop: spacing.s,
    },
    timelineRow: {
      flexDirection: 'row',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    timelineRail: {
      width: 18,
      alignItems: 'center',
    },
    timelineDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      marginTop: 4,
    },
    timelineLine: {
      flex: 1,
      width: 2,
      marginTop: 4,
      backgroundColor: isDark ? colors.border : colors.borderLight,
    },
    timelineBody: {
      flex: 1,
      paddingBottom: spacing.xs,
    },
    timelineTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    timelineDescription: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 17,
    },
    timelineAt: {
      marginTop: 4,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    eventRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    eventIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    eventBody: {
      flex: 1,
    },
    eventTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    eventDescription: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 17,
    },
    eventMeta: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
    },
    eventAmount: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
  });
