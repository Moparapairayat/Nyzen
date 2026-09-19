import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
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

export function LoanEligibilityScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getLoanEligibility();
        if (!mounted) return;
        setEligibility((response?.eligibility as Record<string, any>) ?? null);
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Unable to load eligibility right now.',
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

  const availableLimit = Number(eligibility?.available_limit ?? 0);
  const recommendedTenure = Number(eligibility?.recommended_tenure_months ?? 6);
  const score = Number(eligibility?.score ?? 720);
  const kycStatus = String(eligibility?.kyc_status ?? 'PENDING').trim().toUpperCase();
  const hasActiveLoan = Boolean(eligibility?.has_active_loan);
  const isEligible = Boolean(eligibility?.eligible);
  const message = String(eligibility?.message ?? 'NyZen is reviewing your current loan profile.');
  const walletBalance = Number(eligibility?.wallet_balance ?? 0);
  const walletBalanceCurrency =
    String(eligibility?.wallet_balance_currency ?? activeCurrency).trim().toUpperCase() ||
    activeCurrency;
  const walletPreviewAmount = Number(eligibility?.wallet_credit_preview_amount ?? 0);
  const walletPreviewCurrency =
    String(eligibility?.wallet_credit_preview_currency ?? activeCurrency).trim().toUpperCase() ||
    activeCurrency;
  const transactionVolumeBdt = Number(eligibility?.successful_transaction_volume_bdt ?? 0);
  const minimumTransactionVolumeBdt = Number(eligibility?.minimum_transaction_volume_bdt ?? 50000);
  const meetsTransactionVolumeRequirement = Boolean(eligibility?.meets_transaction_volume_requirement);
  const missingFields = Array.isArray(eligibility?.missing_fields)
    ? (eligibility?.missing_fields as string[])
    : [];
  const tips = Array.isArray(eligibility?.tips) ? (eligibility?.tips as string[]) : [];
  const statusLabel = hasActiveLoan ? 'Active Loan' : isEligible ? 'Eligible' : 'Under Review';
  const statusTone = hasActiveLoan ? colors.warning : isEligible ? colors.success : colors.info;
  const statusSoft = hasActiveLoan
    ? isDark
      ? 'rgba(251, 191, 36, 0.18)'
      : 'rgba(180, 83, 9, 0.12)'
    : isEligible
      ? isDark
        ? 'rgba(52, 211, 153, 0.18)'
        : 'rgba(21, 128, 61, 0.12)'
      : isDark
        ? 'rgba(96, 165, 250, 0.18)'
        : 'rgba(37, 99, 235, 0.12)';

  const factorRows = useMemo(
    () => [
      {
        label: 'Main KYC',
        detail: kycStatus === 'APPROVED' ? 'Verified and ready' : kycStatus,
        ok: kycStatus === 'APPROVED',
      },
      {
        label: 'Wallet balance',
        detail: formatCurrencyAmount(walletBalance, walletBalanceCurrency as any),
        ok: walletBalance > 0,
      },
      {
        label: 'Bangladesh limit',
        detail: formatCurrencyAmount(availableLimit, 'BDT' as any),
        ok: availableLimit > 0,
      },
      {
        label: 'Transaction volume',
        detail: `${formatCurrencyAmount(transactionVolumeBdt, 'BDT' as any)} / ${formatCurrencyAmount(minimumTransactionVolumeBdt, 'BDT' as any)}`,
        ok: meetsTransactionVolumeRequirement,
      },
      {
        label: 'Profile readiness',
        detail: missingFields.length ? missingFields.join(', ') : 'No missing fields',
        ok: missingFields.length === 0,
      },
      {
        label: 'Loan standing',
        detail: hasActiveLoan ? 'Repayment already active' : 'No active loan',
        ok: !hasActiveLoan,
      },
    ],
    [
      availableLimit,
      hasActiveLoan,
      kycStatus,
      meetsTransactionVolumeRequirement,
      minimumTransactionVolumeBdt,
      missingFields,
      transactionVolumeBdt,
      walletBalance,
      walletBalanceCurrency,
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Loan Eligibility"
        subtitle="Check your Bangladesh loan readiness"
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
            <View style={styles.heroIconWrap}>
              <AppIcon ionicon="shield-checkmark-outline" size={20} color={colors.white} />
            </View>
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroTitle}>
                {isLoading
                  ? 'Checking eligibility...'
                  : hasActiveLoan
                    ? 'Existing loan already active'
                    : isEligible
                      ? 'Ready for NyZen Bangladesh loan offers'
                      : 'Eligibility currently under review'}
              </Text>
              <Text style={styles.heroSubtitle}>{message}</Text>
            </View>
            <View style={styles.heroStatusPill}>
              <Text style={styles.heroStatusText}>{statusLabel}</Text>
            </View>
          </View>

          <View style={styles.heroLimitRow}>
            <View style={styles.heroLimitBlock}>
              <Text style={styles.heroMetricLabel}>Available limit</Text>
              <Text style={styles.heroMetricValue}>{formatCurrencyAmount(availableLimit, 'BDT' as any)}</Text>
            </View>
            <View style={styles.heroLimitBlock}>
              <Text style={styles.heroMetricLabel}>Wallet credit preview</Text>
              <Text style={styles.heroMetricValue}>
                {formatCurrencyAmount(walletPreviewAmount, walletPreviewCurrency as any)}
              </Text>
            </View>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Score</Text>
              <Text style={styles.heroStatValue}>{score}</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>Recommended tenure</Text>
              <Text style={styles.heroStatValue}>{recommendedTenure}M</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatLabel}>KYC</Text>
              <Text style={styles.heroStatValue}>{kycStatus === 'APPROVED' ? 'Verified' : 'Review'}</Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card style={styles.errorCard}>
            <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Eligibility Snapshot</Text>
          <View style={styles.snapshotRow}>
            <View style={[styles.snapshotMetric, { backgroundColor: statusSoft }]}> 
              <Text style={styles.snapshotLabel}>Status</Text>
              <Text style={[styles.snapshotValue, { color: statusTone }]}>{statusLabel}</Text>
            </View>
            <View style={styles.snapshotMetric}>
              <Text style={styles.snapshotLabel}>Transaction volume</Text>
              <Text style={styles.snapshotValue}>
                {formatCurrencyAmount(transactionVolumeBdt, 'BDT' as any)}
              </Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Eligibility Factors</Text>
          {factorRows.map((item) => (
            <View key={item.label} style={styles.factorRow}>
              <View style={styles.factorTextWrap}>
                <Text style={styles.factorLabel}>{item.label}</Text>
                <Text style={styles.factorDetail}>{item.detail}</Text>
              </View>
              <View
                style={[
                  styles.factorState,
                  {
                    backgroundColor: item.ok
                      ? isDark
                        ? 'rgba(52, 211, 153, 0.18)'
                        : 'rgba(21, 128, 61, 0.12)'
                      : isDark
                        ? 'rgba(248, 113, 113, 0.18)'
                        : 'rgba(220, 38, 38, 0.12)',
                  },
                ]}
              >
                <AppIcon
                  ionicon={item.ok ? 'checkmark' : 'close'}
                  size={16}
                  color={item.ok ? colors.success : colors.danger}
                />
              </View>
            </View>
          ))}
        </Card>

        {missingFields.length ? (
          <Card style={styles.warningCard}>
            <View style={styles.warningHeader}>
              <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.warningTitle}>Profile updates needed</Text>
            </View>
            <Text style={styles.warningText}>{missingFields.join(', ')}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>How to improve your limit</Text>
          {(tips.length ? tips : [
            'Complete KYC verification',
            'Keep regular wallet activity',
            'Repay loans on time',
            'Maintain a positive wallet balance',
          ]).map((tip) => (
            <View key={tip} style={styles.tipRow}>
              <View style={styles.tipDot} />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </Card>

        <View style={styles.ctaRow}>
          <View style={styles.ctaPrimary}>
            <Button label="View Loan Offers" onPress={() => navigation.navigate('LoanOffersScreen')} />
          </View>
          <View style={styles.ctaSecondary}>
            <Button label="Loan History" variant="secondary" onPress={() => navigation.navigate('LoanHistoryScreen')} />
          </View>
        </View>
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
      marginBottom: spacing.m,
      borderRadius: radius.xl,
      padding: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroIconWrap: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.84)',
    },
    heroStatusPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    heroStatusText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroLimitRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroLimitBlock: {
      flex: 1,
    },
    heroMetricLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.78)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroMetricValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    heroStatsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroStatCard: {
      flex: 1,
      padding: spacing.s,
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
      fontSize: 13,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    snapshotRow: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    snapshotMetric: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    snapshotLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    snapshotValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    factorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    factorTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    factorLabel: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    factorDetail: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    factorState: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorCard: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    errorText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    warningCard: {
      marginBottom: spacing.m,
      backgroundColor: isDark ? 'rgba(180, 83, 9, 0.12)' : 'rgba(180, 83, 9, 0.08)',
    },
    warningHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.xs,
    },
    warningTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.warning,
    },
    warningText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    tipDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginTop: 6,
      backgroundColor: colors.primary,
    },
    tipText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    ctaRow: {
      marginTop: spacing.xs,
      gap: spacing.s,
    },
    ctaPrimary: {},
    ctaSecondary: {},
  });
