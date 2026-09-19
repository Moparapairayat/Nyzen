import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type Partner = {
  id: string;
  code?: string;
  name: string;
  badge?: string;
  description?: string;
  min_amount_bdt?: number;
  max_amount_bdt?: number;
  deposit_options?: number[];
  supported_tenures?: number[];
  rate_by_tenure?: Record<string, number>;
  best_rate?: number;
  maturity_eta?: string;
};

const formatDate = (value?: string | null) => {
  if (!value) return 'Today';
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString();
};

export function SavingsCreateScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const initialPartnerId = String(route.params?.partnerId ?? route.params?.partner?.id ?? '').trim();
  const initialMonthlyAmount = Number(route.params?.monthlyAmountBdt ?? route.params?.monthlyAmount ?? 0);
  const initialTenure = Number(route.params?.tenure ?? 0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [eligibility, setEligibility] = useState<{ eligible: boolean; reason?: string }>({
    eligible: true,
  });
  const [summary, setSummary] = useState<Record<string, any> | null>(null);
  const [tenures, setTenures] = useState<number[]>([]);
  const [rates, setRates] = useState<Record<number, number>>({});
  const [depositPresets, setDepositPresets] = useState<number[]>([]);
  const [partnerId, setPartnerId] = useState(initialPartnerId);
  const [tenure, setTenure] = useState(initialTenure > 0 ? initialTenure : 0);
  const [monthlyAmount, setMonthlyAmount] = useState(initialMonthlyAmount > 0 ? String(initialMonthlyAmount) : '');
  const [startDate] = useState(String(route.params?.startDate ?? new Date().toISOString().slice(0, 10)));
  const [autoPay, setAutoPay] = useState(route.params?.autoPay ?? true);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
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
                min_amount_bdt: Number(item?.min_amount_bdt ?? 0),
                max_amount_bdt: Number(item?.max_amount_bdt ?? 0),
                deposit_options: Array.isArray(item?.deposit_options)
                  ? item.deposit_options.map((value: any) => Number(value)).filter((value: number) => value > 0)
                  : [],
                supported_tenures: Array.isArray(item?.supported_tenures)
                  ? item.supported_tenures.map((value: any) => Number(value)).filter((value: number) => value > 0)
                  : [],
                rate_by_tenure:
                  item?.rate_by_tenure && typeof item.rate_by_tenure === 'object'
                    ? Object.entries(item.rate_by_tenure).reduce<Record<string, number>>((acc, [key, value]) => {
                        const rate = Number(value);
                        if (!Number.isNaN(rate)) {
                          acc[String(key)] = rate;
                        }
                        return acc;
                      }, {})
                    : {},
                best_rate: Number(item?.best_rate ?? 0),
                maturity_eta: String(item?.maturity_eta ?? '').trim() || undefined,
              }))
              .filter((item: Partner) => item.id && item.name)
          : [];

        setPartners(apiPartners);
        if (apiPartners.length) {
          if (!apiPartners.some((item) => item.id === partnerId)) {
            setPartnerId(apiPartners[0].id);
          }
        } else {
          setPartnerId('');
        }

        setEligibility({
          eligible: Boolean(response?.eligibility?.eligible ?? true),
          reason: String(response?.eligibility?.reason ?? ''),
        });
        setSummary(response?.summary && typeof response.summary === 'object' ? response.summary : null);
      } catch (error: any) {
        if (!mounted) return;
        const message = error?.response?.data?.message;
        setErrorText(
          typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Savings setup could not be loaded.',
        );
        setPartners([]);
        setPartnerId('');
        setSummary(null);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const selectedPartner = useMemo(
    () => partners.find((item) => item.id === partnerId) ?? partners[0] ?? null,
    [partnerId, partners],
  );

  useEffect(() => {
    const partnerTenures = selectedPartner?.supported_tenures?.length
      ? selectedPartner.supported_tenures
      : [];
    setTenures(partnerTenures);
    if (partnerTenures.length > 0 && !partnerTenures.includes(tenure)) {
      setTenure(partnerTenures[0]);
    } else if (partnerTenures.length === 0) {
      setTenure(0);
    }

    const partnerRates =
      selectedPartner?.rate_by_tenure && Object.keys(selectedPartner.rate_by_tenure).length
        ? Object.entries(selectedPartner.rate_by_tenure).reduce<Record<number, number>>((acc, [key, value]) => {
            const month = Number(key);
            const rate = Number(value);
            if (month > 0 && Number.isFinite(rate)) {
              acc[month] = rate;
            }
            return acc;
          }, {})
        : {};
    setRates(partnerRates);

    const options = selectedPartner?.deposit_options?.length
      ? selectedPartner.deposit_options
      : [];
    setDepositPresets(options);
    if (options.length > 0 && !options.includes(Number(monthlyAmount))) {
      setMonthlyAmount(String(options[0]));
    } else if (options.length === 0) {
      setMonthlyAmount('');
    }
  }, [selectedPartner, tenure, monthlyAmount]);

  const monthlyAmountBdt = Number(monthlyAmount) || 0;
  const rate = Number(rates[tenure] ?? selectedPartner?.best_rate ?? 0);
  const totalContributionBdt = monthlyAmountBdt * tenure;
  const estimatedMaturityBdt = totalContributionBdt * (1 + rate / 100);
  const existingSaved = Number(summary?.total_saved_wallet ?? summary?.total_saved ?? 0);

  const depositOptions = depositPresets.map((amount) => ({
    value: String(amount),
    label: formatCurrencyAmount(amount, 'BDT' as any),
  }));

  const tenureOptions = tenures.map((months) => ({
    value: String(months),
    label: `${months} months`,
  }));

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Open DPS"
        subtitle="Bangladesh savings plan"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroPill}>
              <AppIcon ionicon="shield-checkmark-outline" size={13} color={colors.white} />
              <Text style={styles.heroPillText}>Open DPS</Text>
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeLabel}>Rate</Text>
              <Text style={styles.heroBadgeText}>{rate.toFixed(2)}%</Text>
            </View>
          </View>

          <View style={styles.heroAmountRow}>
            <Text style={styles.heroValue}>{formatCurrencyAmount(monthlyAmountBdt, 'BDT' as any)}</Text>
            <Text style={styles.heroValueSuffix}>/month</Text>
          </View>

          <Text style={styles.heroSubtitle}>
            Estimated maturity {formatCurrencyAmount(estimatedMaturityBdt, 'BDT' as any)} after {tenure} months.
          </Text>

          <View style={styles.heroHighlightsRow}>
            <View style={styles.heroHighlightCard}>
              <Text style={styles.heroHighlightLabel}>Wallet debit</Text>
              <Text style={styles.heroHighlightValue}>{activeCurrency}</Text>
            </View>
            <View style={styles.heroHighlightCard}>
              <Text style={styles.heroHighlightLabel}>Saved already</Text>
              <Text style={styles.heroHighlightValue}>
                {formatCurrencyAmount(existingSaved, activeCurrency as any)}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        {!eligibility.eligible && eligibility.reason ? (
          <Card>
            <View style={styles.noticeRow}>
              <AppIcon ionicon="alert-circle-outline" size={18} color={colors.warning} />
              <Text style={styles.errorText}>{eligibility.reason}</Text>
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Savings Partner</Text>
          {partners.length ? (
            <>
              <View style={styles.chipRow}>
                {partners.map((item) => (
                  <Chip key={item.id} label={item.name} selected={partnerId === item.id} onPress={() => setPartnerId(item.id)} />
                ))}
              </View>
              {selectedPartner ? (
                <View style={styles.partnerSummary}>
                  <Text style={styles.partnerTitle}>{selectedPartner.name}</Text>
                  <Text style={styles.partnerBodyText}>
                    {selectedPartner.description || selectedPartner.badge || 'Structured recurring savings with bank partnership.'}
                  </Text>
                  <View style={styles.partnerMetaRow}>
                    <Text style={styles.partnerMeta}>
                      Range {formatCurrencyAmount(Number(selectedPartner.min_amount_bdt ?? 0), 'BDT' as any)} - {formatCurrencyAmount(Number(selectedPartner.max_amount_bdt ?? 0), 'BDT' as any)}
                    </Text>
                    <Text style={styles.partnerMeta}>{selectedPartner.maturity_eta || 'Payout on maturity'}</Text>
                  </View>
                </View>
              ) : null}
            </>
          ) : (
            <Text style={styles.errorText}>
              No approved savings partners are available right now.
            </Text>
          )}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Plan Setup</Text>
          {depositOptions.length ? (
            <Select
              label="Monthly deposit"
              placeholder="Select deposit"
              value={monthlyAmount}
              options={depositOptions}
              onSelect={setMonthlyAmount}
            />
          ) : (
            <Text style={styles.errorText}>No deposit options are available for the selected partner.</Text>
          )}
          {tenureOptions.length ? (
            <Select
              label="Tenure"
              placeholder="Select tenure"
              value={String(tenure)}
              options={tenureOptions}
              onSelect={(value) => setTenure(Number(value))}
            />
          ) : (
            <Text style={styles.errorText}>No tenure options are available for the selected partner.</Text>
          )}
          <View style={styles.readOnlyRow}>
            <Text style={styles.readOnlyLabel}>First contribution date</Text>
            <Text style={styles.readOnlyValue}>{formatDate(startDate)}</Text>
          </View>
          <View style={styles.readOnlyRow}>
            <Text style={styles.readOnlyLabel}>Wallet debit currency</Text>
            <Text style={styles.readOnlyValue}>{activeCurrency}</Text>
          </View>
          <View style={styles.autoPayRow}>
            <View style={styles.autoPayCopy}>
              <Text style={styles.autoPayTitle}>Auto-pay monthly installment</Text>
              <Text style={styles.autoPaySubtitle}>
                NyZen will collect each installment from your active wallet balance when due.
              </Text>
            </View>
            <Pressable
              style={[styles.toggle, autoPay && styles.toggleOn]}
              onPress={() => setAutoPay((prev: boolean) => !prev)}
            >
              <View style={[styles.toggleKnob, autoPay && styles.toggleKnobOn]} />
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Projection</Text>
          <View style={styles.projectionRow}>
            <Text style={styles.projectionLabel}>Total deposits</Text>
            <Text style={styles.projectionValue}>{formatCurrencyAmount(totalContributionBdt, 'BDT' as any)}</Text>
          </View>
          <View style={styles.projectionRow}>
            <Text style={styles.projectionLabel}>Estimated maturity</Text>
            <Text style={styles.projectionValue}>{formatCurrencyAmount(estimatedMaturityBdt, 'BDT' as any)}</Text>
          </View>
          <View style={styles.projectionRow}>
            <Text style={styles.projectionLabel}>Rate</Text>
            <Text style={styles.projectionValue}>{rate.toFixed(2)}% p.a.</Text>
          </View>
          <Text style={styles.infoText}>
            Deposits are fixed in BDT. NyZen will debit your current wallet currency using the latest internal FX when needed.
          </Text>
          <Button
            label="Review DPS Plan"
            onPress={() =>
              navigation.navigate('SavingsReviewScreen', {
                mode: 'open',
                partnerId: selectedPartner?.id,
                partnerCode: selectedPartner?.code,
                partnerName: selectedPartner?.name,
                partnerBadge: selectedPartner?.badge,
                planName: `${selectedPartner?.name ?? 'NyZen'} DPS Plan`,
                monthlyAmountBdt,
                tenure,
                rate,
                autoPay,
                startDate,
                currency: activeCurrency,
              })
            }
            disabled={!eligibility.eligible || !selectedPartner || monthlyAmountBdt <= 0 || tenure <= 0}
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
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroBadge: {
      alignItems: 'flex-end',
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.12)',
      minWidth: 74,
    },
    heroBadgeLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.72)',
    },
    heroBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.white,
    },
    heroAmountRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.xs,
    },
    heroValue: {
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroValueSuffix: {
      marginBottom: 2,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: 'rgba(255,255,255,0.82)',
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.88)',
    },
    heroHighlightsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroHighlightCard: {
      flex: 1,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    heroHighlightLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.74)',
    },
    heroHighlightValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    errorText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 18,
    },
    noticeRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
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
    partnerBodyText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    partnerMetaRow: {
      marginTop: spacing.s,
      gap: spacing.xs,
    },
    partnerMeta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    readOnlyRow: {
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    readOnlyLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    readOnlyValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    autoPayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    autoPayCopy: {
      flex: 1,
    },
    autoPayTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    autoPaySubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 17,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    toggleKnob: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    toggleKnobOn: {
      marginLeft: 20,
      backgroundColor: colors.primary,
    },
    projectionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    projectionLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    projectionValue: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
    infoText: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      lineHeight: 18,
    },
  });
