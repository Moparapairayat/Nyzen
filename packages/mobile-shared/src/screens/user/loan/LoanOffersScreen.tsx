import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import {
  Button,
  Card,
  Chip,
  TopBar,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type LoanOffer = {
  id: string;
  amount: number;
  currency?: string;
  tenure_months: number;
  monthly_installment: number;
  service_fee: number;
  interest_rate: number;
  recommended: boolean;
  label: string;
  is_eligible?: boolean;
  wallet_credit_amount?: number;
  wallet_credit_currency?: string;
  total_repayable?: number;
};

const fallbackOffers: LoanOffer[] = [
  {
    id: 'loan_starter_3m',
    amount: 5000,
    currency: 'BDT',
    tenure_months: 3,
    monthly_installment: 3506.67,
    service_fee: 180,
    total_repayable: 10520,
    wallet_credit_amount: 40.89,
    wallet_credit_currency: 'USD',
    interest_rate: 1.8,
    recommended: false,
    label: 'Starter',
    is_eligible: true,
  },
  {
    id: 'loan_popular_6m',
    amount: 20000,
    currency: 'BDT',
    tenure_months: 6,
    monthly_installment: 3811.67,
    service_fee: 420,
    total_repayable: 22870,
    wallet_credit_amount: 163.54,
    wallet_credit_currency: 'USD',
    interest_rate: 2.1,
    recommended: true,
    label: 'Popular',
    is_eligible: true,
  },
  {
    id: 'loan_long_12m',
    amount: 35000,
    currency: 'BDT',
    tenure_months: 9,
    monthly_installment: 4881.11,
    service_fee: 780,
    total_repayable: 43930,
    wallet_credit_amount: 286.19,
    wallet_credit_currency: 'USD',
    interest_rate: 2.35,
    recommended: false,
    label: 'Long term',
    is_eligible: true,
  },
];

export function LoanOffersScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [offers, setOffers] = useState<LoanOffer[]>(fallbackOffers);
  const [activeFilter, setActiveFilter] = useState('All');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getLoanOffers();
        const rows = Array.isArray(response?.offers) ? (response.offers as LoanOffer[]) : [];
        if (!mounted) return;
        setOffers(rows.length ? rows : fallbackOffers);
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Unable to sync loan offers. Showing fallback offers.',
        );
        setOffers(fallbackOffers);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const filterOptions = useMemo(() => {
    const tenureSet = new Set<number>(
      offers.map((offer) => Number(offer.tenure_months)).filter((value) => value > 0),
    );
    const tenures = Array.from(tenureSet).sort((a, b) => a - b);
    return ['All', ...tenures.map((month) => `${month} months`)];
  }, [offers]);

  useEffect(() => {
    if (!filterOptions.includes(activeFilter)) {
      setActiveFilter('All');
    }
  }, [activeFilter, filterOptions]);

  const filteredOffers = useMemo(() => {
    if (activeFilter === 'All') return offers;
    const months = Number(activeFilter.split(' ')[0]);
    return offers.filter((offer) => offer.tenure_months === months);
  }, [activeFilter, offers]);

  const maxAmount = offers.length ? Math.max(...offers.map((offer) => Number(offer.amount ?? 0))) : 0;
  const minRate = offers.length ? Math.min(...offers.map((offer) => Number(offer.interest_rate ?? 0))) : 0;
  const recommendedOffer = offers.find((offer) => offer.recommended) ?? offers[0] ?? fallbackOffers[0];

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Loan Offers"
        subtitle="Choose the best Bangladesh loan plan"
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
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroLabel}>Best available range</Text>
              <Text style={styles.heroValue}>{formatCurrencyAmount(maxAmount, 'BDT' as any)}</Text>
              <Text style={styles.heroSubtitle}>
                Lowest rate {minRate.toFixed(1)}% monthly with wallet credit preview of{' '}
                {formatCurrencyAmount(
                  Number(recommendedOffer?.wallet_credit_amount ?? 0),
                  String(recommendedOffer?.wallet_credit_currency ?? activeCurrency).toUpperCase() as any,
                )}
              </Text>
            </View>
            <View style={styles.heroTag}>
              <AppIcon ionicon="flash-outline" size={14} color={colors.white} />
              <Text style={styles.heroTagText}>{isLoading ? 'Syncing' : 'Live offers'}</Text>
            </View>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatBlock}>
              <Text style={styles.heroStatLabel}>Recommended</Text>
              <Text style={styles.heroStatValue}>{recommendedOffer?.label ?? 'Starter'}</Text>
            </View>
            <View style={styles.heroStatBlock}>
              <Text style={styles.heroStatLabel}>Tenure</Text>
              <Text style={styles.heroStatValue}>{recommendedOffer?.tenure_months ?? 0} months</Text>
            </View>
            <View style={styles.heroStatBlock}>
              <Text style={styles.heroStatLabel}>Offers</Text>
              <Text style={styles.heroStatValue}>{offers.length}</Text>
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
          <Text style={styles.sectionTitle}>Filter by tenure</Text>
          <View style={styles.filterRow}>
            {filterOptions.map((filter) => (
              <Chip
                key={filter}
                label={filter}
                selected={activeFilter === filter}
                onPress={() => setActiveFilter(filter)}
              />
            ))}
          </View>
        </Card>

        {filteredOffers.map((offer) => {
          const walletCurrency = String(offer.wallet_credit_currency ?? activeCurrency).toUpperCase();
          const offerDisabled = offer.is_eligible === false;
          return (
            <Card
              key={offer.id}
              style={[
                styles.offerCard,
                offer.recommended ? styles.offerCardFeatured : null,
                offerDisabled ? styles.offerCardDisabled : null,
              ]}
            >
              <View style={styles.offerHeader}>
                <View style={styles.offerIcon}>
                  <AppIcon
                    ionicon={offer.recommended ? 'sparkles-outline' : 'wallet-outline'}
                    size={18}
                    color={colors.primary}
                  />
                </View>
                <View style={styles.offerHeaderText}>
                  <View style={styles.offerTitleRow}>
                    <Text style={styles.offerPlanName}>{offer.label}</Text>
                    {offer.recommended ? (
                      <View style={styles.recommendedBadge}>
                        <Text style={styles.recommendedBadgeText}>Recommended</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.offerPlanSubtitle}>{offer.tenure_months} month repayment plan</Text>
                </View>
              </View>

              <Text style={styles.offerAmount}>
                {formatCurrencyAmount(offer.amount, (offer.currency ?? 'BDT') as any)}
              </Text>

              <View style={styles.walletCreditStrip}>
                <Text style={styles.walletCreditLabel}>Wallet credit preview</Text>
                <Text style={styles.walletCreditValue}>
                  {formatCurrencyAmount(Number(offer.wallet_credit_amount ?? 0), walletCurrency as any)}
                </Text>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Installment</Text>
                  <Text style={styles.metricValue}>
                    {formatCurrencyAmount(offer.monthly_installment, 'BDT' as any)}
                  </Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Rate</Text>
                  <Text style={styles.metricValue}>{offer.interest_rate}% / month</Text>
                </View>
              </View>

              <View style={styles.breakdownCard}>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Service fee</Text>
                  <Text style={styles.breakdownValue}>{formatCurrencyAmount(offer.service_fee, 'BDT' as any)}</Text>
                </View>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Total repayable</Text>
                  <Text style={styles.breakdownValue}>
                    {formatCurrencyAmount(Number(offer.total_repayable ?? 0), 'BDT' as any)}
                  </Text>
                </View>
              </View>

              <Button
                label={offerDisabled ? 'Not Eligible' : 'Select Offer'}
                disabled={offerDisabled}
                onPress={() =>
                  navigation.navigate('LoanRepaymentScreen', {
                    offer: {
                      id: offer.id,
                      amount: offer.amount,
                      currency: offer.currency ?? 'BDT',
                      tenure_months: offer.tenure_months,
                      monthly_installment: offer.monthly_installment,
                      service_fee: offer.service_fee,
                      interest_rate: offer.interest_rate,
                      total_repayable: offer.total_repayable,
                      wallet_credit_amount: offer.wallet_credit_amount,
                      wallet_credit_currency: offer.wallet_credit_currency,
                      label: offer.label,
                    },
                  })
                }
              />
            </Card>
          );
        })}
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
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    heroTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.76)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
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
      color: 'rgba(255,255,255,0.82)',
    },
    heroTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroTagText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroStatsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroStatBlock: {
      flex: 1,
      borderRadius: radius.l,
      padding: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroStatLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.68)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroStatValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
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
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    offerCard: {
      marginBottom: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: colors.surface,
    },
    offerCardFeatured: {
      borderColor: colors.primary,
      borderLeftWidth: 4,
      backgroundColor: colors.surface,
    },
    offerCardDisabled: {
      opacity: 0.7,
    },
    offerHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    offerIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    offerHeaderText: {
      flex: 1,
      minWidth: 0,
    },
    offerTitleRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.s,
    },
    offerPlanName: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    recommendedBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    recommendedBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    offerPlanSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    offerAmount: {
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.text,
      marginBottom: spacing.s,
    },
    walletCreditStrip: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
      marginBottom: spacing.s,
      gap: spacing.s,
    },
    walletCreditLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    walletCreditValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    metricsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    metricCard: {
      flex: 1,
      padding: spacing.s,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.background : colors.surfaceAlt,
    },
    metricLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: colors.body,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    metricValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    breakdownCard: {
      paddingTop: spacing.s,
      marginBottom: spacing.s,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    breakdownRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.s,
      gap: spacing.s,
    },
    breakdownLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      flex: 1,
    },
    breakdownValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
  });
