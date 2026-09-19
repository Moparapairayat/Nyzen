import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import {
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

type LoanOfferItem = {
  id: string;
  label: string;
  subtitle?: string;
  amount: number;
  currency?: string;
  tenure_months: number;
  service_fee: number;
  interest_rate: number;
  monthly_installment: number;
  total_repayable?: number;
  wallet_credit_amount?: number;
  wallet_credit_currency?: string;
  is_eligible?: boolean;
  next_due_at?: string;
  remaining_balance_bdt?: number;
  recommended?: boolean;
};

type ProductCardItem = {
  id: string;
  title: string;
  subtitle: string;
  rate: string;
  tenure: string;
  icon: string;
  recommended?: boolean;
  creditLabel?: string | null;
};

const fallbackProducts: ProductCardItem[] = [
  {
    id: 'loan_salary_advance_3m',
    title: 'Salary Advance',
    subtitle: 'Short-term support for salaried users in Bangladesh.',
    rate: '1.8% monthly',
    tenure: '3 months',
    icon: 'briefcase-outline',
    recommended: true,
    creditLabel: 'On approval',
  },
  {
    id: 'loan_instant_cash_6m',
    title: 'Instant Cash',
    subtitle: 'General cash support with balanced monthly installments.',
    rate: '2.1% monthly',
    tenure: '6 months',
    icon: 'flash-outline',
    creditLabel: 'On approval',
  },
  {
    id: 'loan_flexi_support_9m',
    title: 'Flexi Support',
    subtitle: 'Longer repayment window for larger Bangladesh-only disbursements.',
    rate: '2.35% monthly',
    tenure: '9 months',
    icon: 'cash-outline',
    creditLabel: 'On approval',
  },
];

export function LoanScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [offers, setOffers] = useState<LoanOfferItem[]>([]);
  const [eligibility, setEligibility] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const offersResponse = await userService.getLoanOffers();
        const rows = Array.isArray(offersResponse?.offers)
          ? (offersResponse.offers as LoanOfferItem[])
          : [];
        const eligibilityPayload =
          offersResponse?.eligibility ??
          (await userService.getLoanEligibility())?.eligibility ??
          null;

        if (!mounted) return;
        setOffers(rows);
        setEligibility(eligibilityPayload as Record<string, any> | null);
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Loan data sync failed. Showing fallback values.',
        );
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const activeLoan = eligibility?.active_loan ?? null;
  const hasActiveLoan = Boolean(eligibility?.has_active_loan && activeLoan);
  const availableLimit = Number(eligibility?.available_limit ?? 0);
  const walletPreviewCurrency =
    String(eligibility?.wallet_credit_preview_currency ?? activeCurrency).trim().toUpperCase() ||
    activeCurrency;
  const walletPreviewAmount = Number(eligibility?.wallet_credit_preview_amount ?? 0);
  const outstanding = Number(
    activeLoan?.remaining_balance_bdt ?? activeLoan?.total_repayable ?? activeLoan?.principal_bdt ?? 0,
  );
  const monthlyInstallment = Number(
    activeLoan?.next_due_amount_bdt ?? activeLoan?.monthly_installment ?? 0,
  );
  const nextDue = activeLoan?.next_due_at
    ? new Date(activeLoan.next_due_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })
    : 'No due date';
  const activeLoanStatus = String(activeLoan?.loan_status ?? activeLoan?.status_text ?? 'active')
    .trim()
    .toLowerCase();
  const activeLoanStatusLabel = activeLoanStatus
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
  const statusIsOverdue = activeLoanStatus === 'overdue';
  const statusTint = statusIsOverdue ? colors.danger : colors.success;
  const statusSoft = statusIsOverdue
    ? isDark
      ? 'rgba(248, 113, 113, 0.18)'
      : 'rgba(220, 38, 38, 0.12)'
    : isDark
      ? 'rgba(52, 211, 153, 0.18)'
      : 'rgba(21, 128, 61, 0.12)';

  const rate = useMemo(() => {
    const recommended = offers.find((item) => item.recommended) ?? offers[0];
    return Number(recommended?.interest_rate ?? 2.2);
  }, [offers, activeCurrency]);

  const products = useMemo<ProductCardItem[]>(() => {
    if (offers.length) {
      return offers.map((item) => ({
        id: item.id,
        title: item.label ?? 'Loan',
        subtitle:
          item.subtitle ??
          `${item.tenure_months} months term - Wallet credit approx ${formatCurrencyAmount(
            Number(item.wallet_credit_amount ?? 0),
            (item.wallet_credit_currency ?? activeCurrency) as any,
          )}`,
        rate: `${item.interest_rate}% monthly`,
        tenure: `${item.tenure_months} months`,
        icon: 'cash-outline',
        recommended: Boolean(item.recommended),
        creditLabel:
          Number(item.wallet_credit_amount ?? 0) > 0
            ? formatCurrencyAmount(
                Number(item.wallet_credit_amount ?? 0),
                (item.wallet_credit_currency ?? activeCurrency) as any,
              )
            : 'On approval',
      }));
    }
    return fallbackProducts;
  }, [offers, activeCurrency]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Loan"
        subtitle="Flexible credit, fast approval"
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
            <View>
              <Text style={styles.heroLabel}>Available limit</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(availableLimit, 'BDT' as any)}
              </Text>
              <Text style={styles.heroSubtitle}>
                Wallet credit preview {formatCurrencyAmount(walletPreviewAmount, walletPreviewCurrency as any)}
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="shield-checkmark-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>{isLoading ? 'Checking...' : 'Pre-approved'}</Text>
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Outstanding</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(outstanding, 'BDT' as any)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Next due</Text>
              <Text style={styles.heroStatValue}>{nextDue}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Rate</Text>
              <Text style={styles.heroStatValue}>{rate.toFixed(1)}%</Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <View style={styles.actionRow}>
          <Pressable
            style={styles.actionCard}
            onPress={() => navigation.navigate('LoanEligibilityScreen')}
          >
            <View style={styles.actionIcon}>
              <AppIcon ionicon="checkmark-circle-outline" size={18} color={colors.primary} />
            </View>
            <Text style={styles.actionTitle}>Eligibility</Text>
            <Text style={styles.actionSubtitle}>Check your limit</Text>
          </Pressable>
          <Pressable style={styles.actionCard} onPress={() => navigation.navigate('LoanOffersScreen')}>
            <View style={styles.actionIcon}>
              <AppIcon ionicon="cash-outline" size={18} color={colors.primary} />
            </View>
            <Text style={styles.actionTitle}>Offers</Text>
            <Text style={styles.actionSubtitle}>Choose a plan</Text>
          </Pressable>
          <Pressable style={styles.actionCard} onPress={() => navigation.navigate('LoanHistoryScreen')}>
            <View style={styles.actionIcon}>
              <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
            </View>
            <Text style={styles.actionTitle}>History</Text>
            <Text style={styles.actionSubtitle}>Track previous loans</Text>
          </Pressable>
        </View>

        {hasActiveLoan ? (
          <Card
            style={[
              styles.activeLoanCard,
              {
                borderColor: statusTint,
                borderLeftColor: statusTint,
              },
            ]}
          >
            <View style={styles.activeHeaderRow}>
              <View style={styles.activeTitleWrap}>
                <Text style={styles.activeEyebrow}>Active Loan</Text>
                <Text style={styles.activeLoanName}>{activeLoan?.label ?? 'NyZen Loan'}</Text>
              </View>
              <View style={[styles.activeStatusChip, { backgroundColor: statusSoft }]}>
                <View style={[styles.activeStatusDot, { backgroundColor: statusTint }]} />
                <Text style={[styles.activeStatusText, { color: statusTint }]}>{activeLoanStatusLabel}</Text>
              </View>
            </View>

            <View style={styles.activeCreditStrip}>
              <View style={styles.activeCreditIcon}>
                <AppIcon ionicon="wallet-outline" size={18} color={colors.primary} />
              </View>
              <View style={styles.activeCreditContent}>
                <Text style={styles.activeCreditLabel}>Wallet credited</Text>
                <Text style={styles.activeCreditValue}>
                  {formatCurrencyAmount(
                    Number(activeLoan?.wallet_credit_amount ?? 0),
                    (activeLoan?.wallet_credit_currency ?? activeCurrency) as any,
                  )}
                </Text>
              </View>
              <View style={styles.activeTenureChip}>
                <Text style={styles.activeTenureText}>{activeLoan?.tenure_months ?? 6}M term</Text>
              </View>
            </View>

            <Text style={styles.activeBalanceLabel}>Outstanding balance</Text>
            <Text style={styles.activeBalanceValue}>{formatCurrencyAmount(outstanding, 'BDT' as any)}</Text>

            <View style={styles.activeInsightsRow}>
              <View style={styles.activeInsightItem}>
                <Text style={styles.activeInsightLabel}>Next due</Text>
                <Text style={styles.activeInsightValue}>{nextDue}</Text>
              </View>
              <View style={styles.activeInsightDivider} />
              <View style={styles.activeInsightItem}>
                <Text style={styles.activeInsightLabel}>Installment</Text>
                <Text style={styles.activeInsightValue}>
                  {formatCurrencyAmount(monthlyInstallment, 'BDT' as any)}
                </Text>
              </View>
              <View style={styles.activeInsightDivider} />
              <View style={styles.activeInsightItem}>
                <Text style={styles.activeInsightLabel}>Rate</Text>
                <Text style={styles.activeInsightValue}>{Number(activeLoan?.interest_rate ?? rate).toFixed(1)}%</Text>
              </View>
            </View>

            <Pressable
              style={styles.activeManageShell}
              onPress={() =>
                navigation.navigate('LoanDetailsScreen', {
                  reference: activeLoan?.reference ?? activeLoan?.trx,
                  loan: activeLoan,
                })
              }
            >
              <LinearGradient
                colors={statusIsOverdue ? ['#8F2D2D', colors.danger] : gradients.brand}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.activeManageRow}
              >
                <View>
                  <Text style={styles.activeManageLabel}>Manage loan</Text>
                  <Text style={styles.activeManageHint}>View repayment schedule and payment state</Text>
                </View>
                <View style={styles.activeManageArrowWrap}>
                  <AppIcon ionicon="chevron-forward" size={18} color={colors.white} />
                </View>
              </LinearGradient>
            </Pressable>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Loan Products</Text>
          {products.map((product) => (
            <View
              key={product.id}
              style={[
                styles.productCard,
                product.recommended ? styles.productCardRecommended : null,
              ]}
            >
              <View style={styles.productHeader}>
                <View style={styles.productIcon}>
                  <AppIcon ionicon={product.icon as any} size={18} color={colors.primary} />
                </View>
                <View style={styles.productBody}>
                  <View style={styles.productTitleRow}>
                    <Text style={styles.productTitle}>{product.title}</Text>
                    {product.recommended ? (
                      <View style={styles.productBadge}>
                        <Text style={styles.productBadgeText}>Recommended</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.productSubtitle}>{product.subtitle}</Text>
                </View>
              </View>

              <View style={styles.productMetaRow}>
                <View style={styles.productMetaItem}>
                  <Text style={styles.productMetaLabel}>Rate</Text>
                  <Text style={styles.productMetaValue}>{product.rate}</Text>
                </View>
                <View style={styles.productMetaItem}>
                  <Text style={styles.productMetaLabel}>Tenure</Text>
                  <Text style={styles.productMetaValue}>{product.tenure}</Text>
                </View>
                <View style={styles.productMetaItem}>
                  <Text style={styles.productMetaLabel}>Credit</Text>
                  <Text style={styles.productMetaValue}>{product.creditLabel ?? 'On approval'}</Text>
                </View>
              </View>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>How it works</Text>
          <View style={styles.stepRow}>
            <View style={styles.stepIcon}>
              <Text style={styles.stepNumber}>1</Text>
            </View>
            <Text style={styles.stepText}>Check eligibility and choose an offer.</Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepIcon}>
              <Text style={styles.stepNumber}>2</Text>
            </View>
            <Text style={styles.stepText}>Review repayment schedule and confirm.</Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepIcon}>
              <Text style={styles.stepNumber}>3</Text>
            </View>
            <Text style={styles.stepText}>Funds are credited to your active wallet currency after approval.</Text>
          </View>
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
      fontSize: 24,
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
    actionRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    actionCard: {
      flex: 1,
      padding: spacing.m,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: colors.surface,
    },
    actionIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    actionTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    actionSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    activeLoanCard: {
      padding: spacing.m,
      borderWidth: 1,
      borderLeftWidth: 4,
    },
    activeHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    activeTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    activeEyebrow: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    activeLoanName: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
    },
    activeStatusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s,
      paddingVertical: 7,
      borderRadius: radius.max,
    },
    activeStatusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    activeStatusText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    activeCreditStrip: {
      marginTop: spacing.m,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    activeCreditIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activeCreditContent: {
      flex: 1,
      minWidth: 0,
    },
    activeCreditLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    activeCreditValue: {
      marginTop: 2,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    activeTenureChip: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: isDark ? colors.background : colors.surface,
    },
    activeTenureText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    activeBalanceLabel: {
      marginTop: spacing.m,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    activeBalanceValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.text,
    },
    activeInsightsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.m,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    activeInsightItem: {
      flex: 1,
      minWidth: 0,
    },
    activeInsightLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    activeInsightValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    activeInsightDivider: {
      width: 1,
      height: 28,
      marginHorizontal: spacing.s,
      backgroundColor: isDark ? colors.border : colors.borderLight,
    },
    activeManageShell: {
      marginTop: spacing.m,
      borderRadius: radius.l,
      overflow: 'hidden',
    },
    activeManageRow: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    activeManageLabel: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.white,
    },
    activeManageHint: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.82)',
    },
    activeManageArrowWrap: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    productCard: {
      padding: spacing.m,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      marginBottom: spacing.s,
    },
    productCardRecommended: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    productHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    productIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: isDark ? colors.background : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    productBody: {
      flex: 1,
      minWidth: 0,
    },
    productTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    productTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      flex: 1,
    },
    productBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    productBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    productSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    productMetaRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    productMetaItem: {
      flex: 1,
      minWidth: 0,
    },
    productMetaLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    productMetaValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    stepRow: {
      flexDirection: 'row',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    stepIcon: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumber: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    stepText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
  });
