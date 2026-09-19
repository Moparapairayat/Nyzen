import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, TopBar, fonts, gradients, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type LoanRow = Record<string, any>;

function normalizeLoanStatus(value: string): 'active' | 'overdue' | 'paid' | 'closed' {
  const normalized = value.trim().toLowerCase();
  if (normalized.includes('overdue')) return 'overdue';
  if (normalized.includes('paid')) return 'paid';
  if (normalized.includes('closed')) return 'closed';
  return 'active';
}

function statusTone(status: string, colors: any, isDark: boolean) {
  const normalized = normalizeLoanStatus(status);
  if (normalized === 'overdue') {
    return {
      text: colors.warning,
      bg: isDark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(180, 83, 9, 0.12)',
      border: colors.warning,
      icon: 'alert-circle-outline' as const,
    };
  }
  if (normalized === 'paid') {
    return {
      text: colors.success,
      bg: isDark ? 'rgba(52, 211, 153, 0.18)' : 'rgba(21, 128, 61, 0.12)',
      border: colors.success,
      icon: 'checkmark-circle-outline' as const,
    };
  }
  if (normalized === 'closed') {
    return {
      text: colors.body,
      bg: isDark ? 'rgba(148,163,184,0.18)' : 'rgba(148,163,184,0.12)',
      border: colors.border,
      icon: 'archive-outline' as const,
    };
  }
  return {
    text: colors.primary,
    bg: isDark ? 'rgba(18, 160, 138, 0.18)' : 'rgba(37, 99, 235, 0.12)',
    border: colors.primary,
    icon: 'time-outline' as const,
  };
}

export function LoanHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'OVERDUE' | 'PAID' | 'CLOSED'>('ALL');

  const historyQuery = useQuery({
    queryKey: ['loan-history'],
    queryFn: () => userService.getLoanHistory({ page: 1, limit: 100 }),
    staleTime: 20_000,
  });

  const allLoans = useMemo<LoanRow[]>(
    () => (Array.isArray(historyQuery.data?.histories) ? historyQuery.data.histories : []),
    [historyQuery.data?.histories],
  );

  const stats = useMemo(() => {
    const base = { total: 0, active: 0, overdue: 0, paid: 0, closed: 0 };
    return allLoans.reduce((carry, loan) => {
      carry.total += 1;
      carry[normalizeLoanStatus(String(loan.loan_status ?? loan.status ?? 'active'))] += 1;
      return carry;
    }, base);
  }, [allLoans]);

  const loans = useMemo(() => {
    if (statusFilter === 'ALL') return allLoans;
    const target = statusFilter.toLowerCase();
    return allLoans.filter(
      (loan) => normalizeLoanStatus(String(loan.loan_status ?? loan.status ?? 'active')) === target,
    );
  }, [allLoans, statusFilter]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Loan History"
        subtitle="Track active, overdue and settled loans"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={gradients.brand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroHeader}>
            <View style={styles.heroTitleWrap}>
              <Text style={styles.heroLabel}>Loan portfolio</Text>
              <Text style={styles.heroValue}>{stats.total}</Text>
              <Text style={styles.heroSubnote}>Total tracked loans</Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="shield-checkmark-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>Bangladesh</Text>
            </View>
          </View>
          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Active</Text>
              <Text style={styles.heroStatValue}>{stats.active}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Overdue</Text>
              <Text style={styles.heroStatValue}>{stats.overdue}</Text>
            </View>
            <View style={styles.heroStatBox}>
              <Text style={styles.heroStatLabel}>Settled</Text>
              <Text style={styles.heroStatValue}>{stats.paid + stats.closed}</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Filter</Text>
          <View style={styles.filterRow}>
            {['ALL', 'ACTIVE', 'OVERDUE', 'PAID', 'CLOSED'].map((item) => (
              <Chip
                key={item}
                label={item === 'ALL' ? 'All' : item[0] + item.slice(1).toLowerCase()}
                selected={statusFilter === item}
                onPress={() => setStatusFilter(item as typeof statusFilter)}
              />
            ))}
          </View>
        </Card>

        {historyQuery.isLoading ? <Text style={styles.helperText}>Loading loan history...</Text> : null}

        {!historyQuery.isLoading && loans.length === 0 ? (
          <Card>
            <Text style={styles.emptyTitle}>No loans found</Text>
            <Text style={styles.emptyText}>Applied and repaid loans will appear here with their lifecycle and repayment state.</Text>
          </Card>
        ) : null}

        {loans.map((loan) => {
          const tone = statusTone(String(loan.loan_status ?? loan.status ?? 'active'), colors, isDark);
          const sourceCurrency = String(loan.wallet_credit_currency ?? activeCurrency).toUpperCase();
          const remainingCurrency = String(loan.remaining_balance_currency ?? 'BDT').toUpperCase();
          const statusLabel = String(loan.loan_status ?? loan.status_text ?? 'Active')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
          return (
            <Pressable
              key={String(loan.reference ?? loan.id)}
              onPress={() =>
                navigation.navigate('LoanDetailsScreen', {
                  reference: loan.reference ?? loan.id,
                  loan,
                })
              }
            >
              <Card style={[styles.loanCard, { borderColor: tone.border, borderLeftColor: tone.border }]}> 
                <View style={styles.loanHeader}>
                  <View style={styles.loanHeaderLeft}>
                    <Text style={styles.loanTitle}>{loan.label ?? 'NyZen Loan'}</Text>
                    <Text style={styles.loanSubtitle}>
                      {loan.tenure_months ?? 0} months · Wallet credit{' '}
                      {formatCurrencyAmount(Number(loan.wallet_credit_amount ?? 0), sourceCurrency as any)}
                    </Text>
                  </View>
                  <View style={[styles.statusChip, { backgroundColor: tone.bg }]}> 
                    <AppIcon ionicon={tone.icon} size={13} color={tone.text} />
                    <Text style={[styles.statusChipText, { color: tone.text }]}>{statusLabel}</Text>
                  </View>
                </View>

                <Text style={styles.loanOutstandingLabel}>Outstanding balance</Text>
                <Text style={styles.loanOutstandingValue}>
                  {formatCurrencyAmount(
                    Number(loan.remaining_balance_bdt ?? loan.total_repayable ?? 0),
                    remainingCurrency as any,
                  )}
                </Text>

                <View style={styles.loanMetaRow}>
                  <View style={styles.loanMetaItem}>
                    <Text style={styles.loanMetaLabel}>Next due</Text>
                    <Text style={styles.loanMetaValue}>
                      {loan.next_due_at ? new Date(loan.next_due_at).toLocaleDateString() : 'Completed'}
                    </Text>
                  </View>
                  <View style={styles.loanMetaItem}>
                    <Text style={styles.loanMetaLabel}>Installment</Text>
                    <Text style={styles.loanMetaValue}>
                      {formatCurrencyAmount(Number(loan.monthly_installment ?? 0), 'BDT' as any)}
                    </Text>
                  </View>
                </View>

                {Number(loan.overdue_amount_bdt ?? 0) > 0 ? (
                  <View style={styles.overdueNotice}>
                    <AppIcon ionicon="warning-outline" size={14} color={colors.warning} />
                    <Text style={styles.overdueNoticeText}>
                      Overdue amount {formatCurrencyAmount(Number(loan.overdue_amount_bdt ?? 0), 'BDT' as any)}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.footerRow}>
                  <Text style={styles.referenceText}>Ref: {loan.reference}</Text>
                  <Text style={styles.metaText}>{loan.created_at_diff ?? 'Recent'}</Text>
                </View>
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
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
    heroTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.72)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.white,
    },
    heroSubnote: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.82)',
    },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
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
    heroStatBox: {
      flex: 1,
      paddingVertical: spacing.s,
      paddingHorizontal: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.72)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroStatValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.white,
    },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, paddingHorizontal: spacing.xs },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    loanCard: {
      marginBottom: spacing.s,
      borderWidth: 1,
      borderLeftWidth: 4,
    },
    loanHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      alignItems: 'flex-start',
    },
    loanHeaderLeft: { flex: 1, minWidth: 0 },
    loanTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    loanSubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    statusChip: {
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    statusChipText: { fontFamily: fonts.bold, fontSize: 11 },
    loanOutstandingLabel: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    loanOutstandingValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.text,
    },
    loanMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    loanMetaItem: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
    },
    loanMetaLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    loanMetaValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    overdueNotice: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(180, 83, 9, 0.08)',
    },
    overdueNoticeText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    footerRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    referenceText: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted, flex: 1 },
    metaText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
  });


