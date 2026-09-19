import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  Chip,
  Select,
  TopBar,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Partner = {
  id: string;
  code?: string;
  name: string;
  badge?: string;
  description?: string;
  best_rate?: number;
  min_amount_bdt?: number;
  max_amount_bdt?: number;
  supported_tenures?: number[];
  deposit_options?: number[];
};

const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString();
};

export function SavingsCalculatorScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const initialPartnerId = String(route.params?.partnerId ?? '').trim();
  const initialMonthlyAmount = Number(route.params?.monthlyAmountBdt ?? 0);
  const initialTenure = Number(route.params?.tenure ?? 0);

  const [isLoading, setIsLoading] = useState(true);
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partnerId, setPartnerId] = useState(initialPartnerId);
  const [monthlyAmount, setMonthlyAmount] = useState(initialMonthlyAmount > 0 ? String(initialMonthlyAmount) : '');
  const [tenure, setTenure] = useState(initialTenure > 0 ? initialTenure : 0);
  const [quote, setQuote] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = await userService.getSavingsCatalog();
        if (!mounted) return;

        const apiPartners: Partner[] = Array.isArray(response?.partners)
          ? response.partners
              .map((item: any) => ({
                id: String(item?.id ?? item?.code ?? '').trim(),
                code: String(item?.code ?? '').trim() || undefined,
                name: String(item?.name ?? '').trim(),
                badge: String(item?.badge ?? '').trim() || undefined,
                description: String(item?.description ?? item?.subtitle ?? '').trim() || undefined,
                best_rate: Number(item?.best_rate ?? 0),
                min_amount_bdt: Number(item?.min_amount_bdt ?? 0),
                max_amount_bdt: Number(item?.max_amount_bdt ?? 0),
                supported_tenures: Array.isArray(item?.supported_tenures)
                  ? item.supported_tenures.map((value: any) => Number(value)).filter((value: number) => value > 0)
                  : [],
                deposit_options: Array.isArray(item?.deposit_options)
                  ? item.deposit_options.map((value: any) => Number(value)).filter((value: number) => value > 0)
                  : [],
              }))
              .filter((item: Partner) => item.id && item.name)
          : [];

        setPartners(apiPartners);
        if (apiPartners.length) {
          const resolvedPartner = apiPartners.find((item) => item.id === initialPartnerId) ?? apiPartners[0];
          setPartnerId(resolvedPartner.id);

          const partnerDeposits = resolvedPartner.deposit_options ?? [];
          const partnerTenures = resolvedPartner.supported_tenures ?? [];

          if (!initialMonthlyAmount || !partnerDeposits.includes(initialMonthlyAmount)) {
            setMonthlyAmount(partnerDeposits.length ? String(partnerDeposits[0]) : '');
          }
          if (!initialTenure || !partnerTenures.includes(initialTenure)) {
            setTenure(partnerTenures.length ? partnerTenures[0] : 0);
          }
        }
      } catch (error) {
        if (!mounted) return;
        setErrorText(extractApiErrorMessage(error, 'Savings calculator could not be loaded.'));
        setPartners([]);
        setPartnerId('');
        setMonthlyAmount('');
        setTenure(0);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [initialMonthlyAmount, initialPartnerId, initialTenure]);

  const selectedPartner = useMemo(
    () => partners.find((item) => item.id === partnerId) ?? partners[0] ?? null,
    [partnerId, partners],
  );

  const depositOptions = useMemo(
    () =>
      (selectedPartner?.deposit_options ?? []).map((amount) => ({
        value: String(amount),
        label: formatCurrencyAmount(amount, 'BDT' as any),
      })),
    [selectedPartner],
  );

  const tenureOptions = useMemo(
    () =>
      (selectedPartner?.supported_tenures ?? []).map((months) => ({
        value: String(months),
        label: `${months} months`,
      })),
    [selectedPartner],
  );

  useEffect(() => {
    if (!selectedPartner) {
      setQuote(null);
      return;
    }

    if (!monthlyAmount || Number(monthlyAmount) <= 0 || tenure <= 0) {
      setQuote(null);
      return;
    }

    let mounted = true;
    const timer = setTimeout(async () => {
      setIsCalculating(true);
      try {
        const response = await userService.getSavingsCalculate({
          partner_id: selectedPartner.id,
          partner_code: selectedPartner.code,
          partner_name: selectedPartner.name,
          plan_name: `${selectedPartner.name} DPS Plan`,
          monthly_amount_bdt: Number(monthlyAmount),
          tenure_months: tenure,
          currency: activeCurrency,
        });

        if (!mounted) return;
        setQuote(response?.quote && typeof response.quote === 'object' ? response.quote : null);
        setErrorText(null);
      } catch (error) {
        if (!mounted) return;
        setQuote(null);
        setErrorText(extractApiErrorMessage(error, 'Savings projection could not be calculated.'));
      } finally {
        if (mounted) setIsCalculating(false);
      }
    }, 180);

    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [activeCurrency, monthlyAmount, selectedPartner, tenure]);

  const primaryAmount = Number(quote?.estimated_maturity_bdt ?? 0);
  const walletCurrency = String(quote?.wallet_currency ?? activeCurrency).toUpperCase();
  const canContinue = Boolean(selectedPartner && quote && Number(monthlyAmount) > 0 && tenure > 0);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="DPS Calculator"
        subtitle="Live savings projection"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroLabel}>Estimated Maturity</Text>
              <Text style={styles.heroValue}>{formatCurrencyAmount(primaryAmount, 'BDT' as any)}</Text>
              <Text style={styles.heroSubtitle}>
                {isCalculating ? 'Refreshing live partner quote...' : 'Projection based on current savings partner rules'}
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="calculator-outline" size={14} color={colors.white} />
              <Text style={styles.heroBadgeText}>
                {quote ? `${Number(quote.annual_rate ?? 0).toFixed(2)}%` : '--'}
              </Text>
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Monthly</Text>
              <Text style={styles.heroStatValue}>{formatCurrencyAmount(Number(monthlyAmount || 0), 'BDT' as any)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Tenure</Text>
              <Text style={styles.heroStatValue}>{tenure > 0 ? `${tenure} months` : '--'}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Wallet Debit</Text>
              <Text style={styles.heroStatValue}>
                {quote ? formatCurrencyAmount(Number(quote.monthly_amount_wallet ?? 0), walletCurrency as any) : '--'}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Partner</Text>
          {partners.length ? (
            <>
              <View style={styles.chipRow}>
                {partners.map((partner) => (
                  <Chip
                    key={partner.id}
                    label={partner.name}
                    selected={partner.id === partnerId}
                    onPress={() => setPartnerId(partner.id)}
                  />
                ))}
              </View>
              {selectedPartner ? (
                <View style={styles.partnerSummary}>
                  <Text style={styles.partnerTitle}>{selectedPartner.name}</Text>
                  <Text style={styles.partnerBody}>
                    {selectedPartner.description || selectedPartner.badge || 'Structured recurring savings with partner bank settlement.'}
                  </Text>
                  <Text style={styles.partnerMeta}>
                    Range {formatCurrencyAmount(Number(selectedPartner.min_amount_bdt ?? 0), 'BDT' as any)} - {formatCurrencyAmount(Number(selectedPartner.max_amount_bdt ?? 0), 'BDT' as any)}
                  </Text>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={styles.emptyText}>
              {isLoading ? 'Loading approved savings partners...' : 'No savings partners are available right now.'}
            </Text>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Projection Inputs</Text>
          {depositOptions.length ? (
            <Select
              label="Monthly deposit"
              placeholder="Select monthly deposit"
              value={monthlyAmount}
              options={depositOptions}
              onSelect={setMonthlyAmount}
            />
          ) : (
            <Text style={styles.emptyText}>No deposit options are available for the selected partner.</Text>
          )}
          {tenureOptions.length ? (
            <Select
              label="Tenure"
              placeholder="Select tenure"
              value={tenure > 0 ? String(tenure) : ''}
              options={tenureOptions}
              onSelect={(value) => setTenure(Number(value))}
            />
          ) : (
            <Text style={styles.emptyText}>No tenure options are available for the selected partner.</Text>
          )}
          <Text style={styles.noteText}>
            This calculator uses live partner rate rules and your active wallet currency for the debit estimate.
          </Text>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Live Projection</Text>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Total deposits</Text>
            <Text style={styles.rowValue}>{formatCurrencyAmount(Number(quote?.total_contribution_bdt ?? 0), 'BDT' as any)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Estimated profit</Text>
            <Text style={styles.rowValue}>{formatCurrencyAmount(Number(quote?.expected_profit_bdt ?? 0), 'BDT' as any)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Estimated maturity</Text>
            <Text style={styles.rowValue}>{formatCurrencyAmount(Number(quote?.estimated_maturity_bdt ?? 0), 'BDT' as any)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Wallet debit today</Text>
            <Text style={styles.rowValue}>
              {quote ? formatCurrencyAmount(Number(quote?.opening_debit ?? 0), walletCurrency as any) : '--'}
            </Text>
          </View>
          <View style={[styles.row, styles.rowLast]}>
            <Text style={styles.rowLabel}>Maturity date</Text>
            <Text style={styles.rowValue}>{formatDate(String(quote?.maturity_at ?? ''))}</Text>
          </View>
        </Card>

        <View style={styles.actionRow}>
          <Button
            label="Open DPS"
            onPress={() =>
              navigation.navigate('SavingsCreateScreen', {
                partnerId: selectedPartner?.id,
                monthlyAmountBdt: monthlyAmount,
                tenure,
                currency: activeCurrency,
              })
            }
            disabled={!canContinue}
          />
          <Button
            label="View Savings History"
            variant="secondary"
            onPress={() => navigation.navigate('SavingsHistoryScreen')}
          />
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
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.85)',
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
      lineHeight: 18,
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
      color: 'rgba(255,255,255,0.78)',
    },
    heroStatValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
      textAlign: 'center',
    },
    heroDivider: {
      width: 1,
      height: 24,
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 18,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    partnerSummary: {
      marginTop: spacing.s,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    partnerTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    partnerBody: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    partnerMeta: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
      lineHeight: 17,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    noteText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 18,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    rowLast: {
      borderBottomWidth: 0,
      paddingBottom: 0,
    },
    rowLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    rowValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
    actionRow: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
  });
