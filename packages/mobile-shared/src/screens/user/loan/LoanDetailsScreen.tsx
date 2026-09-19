import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, gradients, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

function loanTone(status: string, colors: any, isDark: boolean) {
  const normalized = status.trim().toLowerCase();
  if (normalized.includes('overdue')) {
    return {
      color: colors.warning,
      bg: isDark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(180, 83, 9, 0.12)',
      border: colors.warning,
      icon: 'alert-circle-outline' as const,
    };
  }
  if (normalized.includes('paid')) {
    return {
      color: colors.success,
      bg: isDark ? 'rgba(52, 211, 153, 0.18)' : 'rgba(21, 128, 61, 0.12)',
      border: colors.success,
      icon: 'checkmark-circle-outline' as const,
    };
  }
  if (normalized.includes('closed')) {
    return {
      color: colors.body,
      bg: isDark ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.12)',
      border: colors.border,
      icon: 'archive-outline' as const,
    };
  }
  return {
    color: colors.primary,
    bg: isDark ? 'rgba(18, 160, 138, 0.18)' : 'rgba(37, 99, 235, 0.12)',
    border: colors.primary,
    icon: 'cash-outline' as const,
  };
}

export function LoanDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.loan?.reference ?? params.loan?.trx ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['loan-details', reference],
    queryFn: () => userService.getLoanDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const loan = useMemo(
    () =>
      detailsQuery.data?.loan && typeof detailsQuery.data.loan === 'object'
        ? detailsQuery.data.loan
        : (params.loan ?? {}),
    [detailsQuery.data?.loan, params.loan],
  );
  const repayments = useMemo(
    () => (Array.isArray(detailsQuery.data?.repayments) ? detailsQuery.data.repayments : []),
    [detailsQuery.data?.repayments],
  );
  const repaymentPreview = useMemo(
    () =>
      detailsQuery.data?.repayment_preview && typeof detailsQuery.data.repayment_preview === 'object'
        ? detailsQuery.data.repayment_preview
        : {},
    [detailsQuery.data?.repayment_preview],
  );

  const tone = useMemo(
    () => loanTone(String(loan.loan_status ?? loan.status ?? 'active'), colors, isDark),
    [colors, isDark, loan.loan_status, loan.status],
  );
  const activeCurrency = getActiveCurrency();
  const walletCreditCurrency = String(loan.wallet_credit_currency ?? activeCurrency).toUpperCase();
  const canPayDue = repaymentPreview?.due && typeof repaymentPreview.due === 'object';
  const canSettleFull = repaymentPreview?.full && typeof repaymentPreview.full === 'object';
  const loanStatus = String(loan.loan_status ?? loan.status_text ?? 'Active')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
  const totalInstallments = Array.isArray(loan.schedule)
    ? loan.schedule.length
    : Number(loan.total_installments ?? 0);
  const repaidInstallments = Number(loan.repaid_installments ?? 0);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Loan Details"
        subtitle="Repayment and lifecycle tracking"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !loan.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading loan details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !loan.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>
              {extractApiErrorMessage(detailsQuery.error, 'Unable to load loan details.')}
            </Text>
          </View>
        ) : null}

        {loan.reference ? (
          <>
            <LinearGradient
              colors={gradients.brand}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroCard}
            >
              <View style={styles.heroHeader}>
                <View style={styles.heroHeaderLeft}>
                  <View style={styles.heroIconWrap}>
                    <AppIcon ionicon={tone.icon} size={20} color={colors.white} />
                  </View>
                  <View style={styles.heroTextWrap}>
                    <Text style={styles.heroTitle}>{loan.label ?? 'NyZen Loan'}</Text>
                    <Text style={styles.heroSubtitle}>Ref {loan.reference} | {loan.created_at_diff ?? 'Recent update'}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.heroMetaRow}>
                <View style={styles.heroStatusBadge}>
                  <View style={[styles.heroStatusDot, { backgroundColor: tone.color }]} />
                  <Text style={styles.heroStatusText}>{loanStatus}</Text>
                </View>
              </View>

              <Text style={styles.heroAmountLabel}>Outstanding balance</Text>
              <Text style={styles.heroAmountValue}>
                {formatCurrencyAmount(Number(loan.remaining_balance_bdt ?? 0), 'BDT' as any)}
              </Text>


              <View style={styles.heroStatsRow}>
                <View style={styles.heroStatBox}>
                  <Text style={styles.heroStatLabel}>Next due</Text>
                  <Text style={styles.heroStatValue}>
                    {loan.next_due_at ? new Date(loan.next_due_at).toLocaleDateString() : 'Completed'}
                  </Text>
                </View>
                <View style={styles.heroStatBox}>
                  <Text style={styles.heroStatLabel}>Due amount</Text>
                  <Text style={styles.heroStatValue}>
                    {formatCurrencyAmount(Number(loan.next_due_amount_bdt ?? 0), 'BDT' as any)}
                  </Text>
                </View>
                <View style={styles.heroStatBox}>
                  <Text style={styles.heroStatLabel}>Paid</Text>
                  <Text style={styles.heroStatValue}>
                    {repaidInstallments}/{totalInstallments || 0}
                  </Text>
                </View>
              </View>

            </LinearGradient>

            {Number(loan.overdue_amount_bdt ?? 0) > 0 ? (
              <Card style={styles.warningCard}>
                <View style={styles.warningHeader}>
                  <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
                  <Text style={styles.warningTitle}>Repayment attention required</Text>
                </View>
                <Text style={styles.warningText}>
                  Overdue amount {formatCurrencyAmount(Number(loan.overdue_amount_bdt ?? 0), 'BDT' as any)}. Pay the due installment to restore good standing.
                </Text>
              </Card>
            ) : null}

            <Card>
              <Text style={styles.sectionTitle}>Loan Summary</Text>
              <View style={styles.summaryGrid}>
                <View style={styles.summaryMetric}>
                  <Text style={styles.summaryLabel}>Principal</Text>
                  <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(loan.principal_bdt ?? 0), 'BDT' as any)}</Text>
                </View>
                <View style={styles.summaryMetric}>
                  <Text style={styles.summaryLabel}>Wallet credit</Text>
                  <Text style={styles.summaryValue}>
                    {formatCurrencyAmount(Number(loan.wallet_credit_amount ?? 0), walletCreditCurrency as any)}
                  </Text>
                </View>
                <View style={styles.summaryMetric}>
                  <Text style={styles.summaryLabel}>Outstanding</Text>
                  <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(loan.remaining_balance_bdt ?? 0), 'BDT' as any)}</Text>
                </View>
                <View style={styles.summaryMetric}>
                  <Text style={styles.summaryLabel}>Installments</Text>
                  <Text style={styles.summaryValue}>{loan.repaid_installments ?? 0} paid</Text>
                </View>
              </View>
            </Card>

            {canPayDue || canSettleFull ? (
              <Card>
                <Text style={styles.sectionTitle}>Repayment Actions</Text>
                {canPayDue ? (
                  <Button
                    label={`Pay Due Now · ${formatCurrencyAmount(Number(repaymentPreview.due?.source_amount ?? 0), String(repaymentPreview.due?.source_currency ?? activeCurrency).toUpperCase() as any)}`}
                    onPress={() =>
                      navigation.navigate('LoanRepaymentScreen', {
                        mode: 'repay',
                        repaymentMode: 'due',
                        loan,
                        repaymentPreview: repaymentPreview.due,
                      })
                    }
                  />
                ) : null}
                {canSettleFull ? (
                  <View style={styles.secondaryActionWrap}>
                    <Button
                      label={`Settle Full Balance · ${formatCurrencyAmount(Number(repaymentPreview.full?.source_amount ?? 0), String(repaymentPreview.full?.source_currency ?? activeCurrency).toUpperCase() as any)}`}
                      variant="secondary"
                      onPress={() =>
                        navigation.navigate('LoanRepaymentScreen', {
                          mode: 'repay',
                          repaymentMode: 'full',
                          loan,
                          repaymentPreview: repaymentPreview.full,
                        })
                      }
                    />
                  </View>
                ) : null}
              </Card>
            ) : null}

            <Card>
              <Text style={styles.sectionTitle}>Installment Schedule</Text>
              {Array.isArray(loan.schedule) && loan.schedule.length ? (
                loan.schedule.map((item: Record<string, any>) => {
                  const installmentTone = loanTone(String(item.status ?? 'upcoming'), colors, isDark);
                  return (
                    <View key={String(item.installment ?? item.due_at)} style={styles.scheduleRow}>
                      <View style={styles.scheduleHeader}>
                        <Text style={styles.scheduleTitle}>Installment {item.installment ?? '-'}</Text>
                        <View style={[styles.scheduleBadge, { backgroundColor: installmentTone.bg }]}> 
                          <Text style={[styles.scheduleBadgeText, { color: installmentTone.color }]}>
                            {String(item.status ?? 'upcoming').replace(/\b\w/g, (char) => char.toUpperCase())}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.scheduleMeta}>
                        Due {item.due_at ? new Date(item.due_at).toLocaleDateString() : 'TBD'}
                      </Text>
                      <Text style={styles.scheduleAmount}>
                        {formatCurrencyAmount(Number(item.total_due_bdt ?? 0), 'BDT' as any)}
                      </Text>
                    </View>
                  );
                })
              ) : (
                <Text style={styles.helperText}>Installment schedule will appear here after disbursement.</Text>
              )}
            </Card>

            <Card>
              <View style={styles.repaymentHeader}>
                <Text style={styles.sectionTitle}>Repayment Activity</Text>
                <Pressable
                  style={styles.historyLink}
                  onPress={() => navigation.navigate('LoanHistoryScreen')}
                >
                  <Text style={styles.historyLinkText}>Full History</Text>
                  <AppIcon ionicon="chevron-forward" size={14} color={colors.primary} />
                </Pressable>
              </View>
              {repayments.length ? (
                repayments.slice(0, 5).map((repayment: Record<string, any>) => (
                  <View key={String(repayment.reference ?? repayment.id)} style={styles.repaymentRow}>
                    <View style={styles.repaymentLeft}>
                      <Text style={styles.repaymentTitle}>
                        {repayment.repayment_mode === 'full' ? 'Full settlement' : 'Installment paid'}
                      </Text>
                      <Text style={styles.repaymentMeta}>{repayment.created_at_diff ?? repayment.created_at ?? 'Recent'}</Text>
                    </View>
                    <Text style={styles.repaymentAmount}>
                      {formatCurrencyAmount(
                        Number(repayment.amount ?? repayment.source_amount ?? 0),
                        String(repayment.currency ?? repayment.source_currency ?? activeCurrency).toUpperCase() as any,
                      )}
                    </Text>
                  </View>
                ))
              ) : (
                <Text style={styles.helperText}>No repayments recorded yet for this loan.</Text>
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
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: spacing.m, paddingBottom: spacing.xxl },
    centerState: { alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.xxl },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, textAlign: 'center' },
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.s,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroHeaderLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroIconWrap: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroEyebrow: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.7)',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    heroTitle: { marginTop: 2, fontFamily: fonts.bold, fontSize: 18, color: colors.white },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: 'rgba(255,255,255,0.82)',
    },
    heroMetaRow: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
    },
    heroStatusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      alignSelf: 'flex-start',
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(8, 21, 19, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    heroStatusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    heroStatusText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
    heroAmountLabel: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.72)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroAmountValue: { marginTop: 2, fontFamily: fonts.bold, fontSize: 24, color: colors.white },
    heroHighlightsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroHighlightBox: {
      flex: 1,
      minWidth: 0,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroHighlightLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.7)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroHighlightValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    heroStatsRow: { marginTop: spacing.s, flexDirection: 'row', gap: spacing.xs },
    heroStatBox: {
      flex: 1,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.7)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroStatValue: { marginTop: 4, fontFamily: fonts.bold, fontSize: 12, color: colors.white },
    heroProgressCard: {
      marginTop: spacing.s,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(8, 21, 19, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
    },
    heroProgressHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroProgressLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.76)',
    },
    heroProgressValue: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroProgressTrack: {
      marginTop: spacing.s,
      height: 8,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.14)',
      overflow: 'hidden',
    },
    heroProgressFill: {
      height: '100%',
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.94)',
    },
    warningCard: { marginBottom: spacing.m, backgroundColor: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(180, 83, 9, 0.08)' },
    warningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.xs },
    warningTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.warning },
    warningText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    summaryMetric: {
      width: '48%',
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    summaryValue: { marginTop: 4, fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    secondaryActionWrap: { marginTop: spacing.s },
    scheduleRow: {
      paddingVertical: spacing.s,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    scheduleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s },
    scheduleTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, flex: 1 },
    scheduleBadge: { borderRadius: radius.max, paddingHorizontal: spacing.s, paddingVertical: 4 },
    scheduleBadgeText: { fontFamily: fonts.bold, fontSize: 10 },
    scheduleMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    scheduleAmount: { marginTop: 4, fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    repaymentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
    historyLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 7,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    historyLinkText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    repaymentRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    repaymentLeft: { flex: 1, minWidth: 0 },
    repaymentTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    repaymentMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    repaymentAmount: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
  });








