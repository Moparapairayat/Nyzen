import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import { useAuth } from '../../../auth/AuthProvider';

type Campaign = {
  id: string;
  name: string;
  subtitle?: string;
  focus?: string;
  summary?: string;
  organization_name?: string;
  currency?: string;
  target_amount?: number;
  raised_amount?: number;
  progress_percentage?: number;
  beneficiary_count?: number;
  donation_count?: number;
  color?: string;
  icon?: string;
  verified?: boolean;
  impact_copy?: string | null;
  min_amount?: number;
  max_amount?: number;
  suggested_amounts?: number[];
  causes?: string[];
  featured?: boolean;
};

export function DonationScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session } = useAuth();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [selectedCause, setSelectedCause] = useState('');
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['donation-catalog'],
    queryFn: () => userService.getDonationCatalog(),
    staleTime: 30_000,
  });

  const activeCurrency = String(catalogQuery.data?.source?.active_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const campaigns = useMemo<Campaign[]>(
    () => (Array.isArray(catalogQuery.data?.campaigns) ? catalogQuery.data?.campaigns : []),
    [catalogQuery.data?.campaigns],
  );
  const summary = catalogQuery.data?.summary ?? {};
  const recentDonations = useMemo<any[]>(
    () => (Array.isArray(catalogQuery.data?.recent_donations) ? catalogQuery.data?.recent_donations : []),
    [catalogQuery.data?.recent_donations],
  );

  const selectedCampaign = useMemo(
    () => campaigns.find((item) => item.id === selectedCampaignId) ?? campaigns[0] ?? null,
    [campaigns, selectedCampaignId],
  );

  const causeOptions = useMemo(() => {
    const campaignCauses = Array.isArray(selectedCampaign?.causes) ? selectedCampaign?.causes : [];
    const globalCauses = Array.isArray(catalogQuery.data?.causes) ? catalogQuery.data?.causes : [];
    return (campaignCauses.length ? campaignCauses : globalCauses).map((item: any) => String(item ?? '').trim()).filter(Boolean);
  }, [catalogQuery.data?.causes, selectedCampaign?.causes]);

  const quickAmounts = useMemo(() => {
    const values = Array.isArray(selectedCampaign?.suggested_amounts) ? selectedCampaign.suggested_amounts : [];
    return values.length ? values : [10, 25, 50, 100, 250];
  }, [selectedCampaign?.suggested_amounts]);

  useEffect(() => {
    if (!selectedCampaignId && campaigns[0]?.id) {
      setSelectedCampaignId(campaigns[0].id);
    }
  }, [campaigns, selectedCampaignId]);

  useEffect(() => {
    if (!causeOptions.length) return;
    if (!selectedCause || !causeOptions.includes(selectedCause)) {
      setSelectedCause(causeOptions[0]);
    }
  }, [causeOptions, selectedCause]);

  useEffect(() => {
    if (selectedAmount !== null) return;
    if (quickAmounts.length) {
      setSelectedAmount(quickAmounts[0]);
    }
  }, [quickAmounts, selectedAmount]);

  useEffect(() => {
    if (!donorName.trim()) {
      const fallbackName =
        String(catalogQuery.data?.default_donor?.name ?? session?.user?.name ?? '').trim();
      if (fallbackName) setDonorName(fallbackName);
    }
    if (!donorEmail.trim()) {
      const fallbackEmail =
        String(catalogQuery.data?.default_donor?.email ?? session?.user?.email ?? '').trim();
      if (fallbackEmail) setDonorEmail(fallbackEmail);
    }
  }, [catalogQuery.data?.default_donor?.email, catalogQuery.data?.default_donor?.name, donorEmail, donorName, session?.user?.email, session?.user?.name]);

  useEffect(() => {
    const prefill = route.params?.prefillDonation ?? null;
    if (!prefill) return;
    if (prefill.campaign_id) setSelectedCampaignId(String(prefill.campaign_id));
    if (prefill.cause) setSelectedCause(String(prefill.cause));
    if (prefill.donor_name) setDonorName(String(prefill.donor_name));
    if (prefill.donor_email) setDonorEmail(String(prefill.donor_email));
    if (Number(prefill.amount ?? 0) > 0) {
      const amount = Number(prefill.amount);
      if (quickAmounts.includes(amount)) {
        setSelectedAmount(amount);
        setCustomAmount('');
      } else {
        setSelectedAmount(null);
        setCustomAmount(String(amount));
      }
    }
  }, [quickAmounts, route.params?.prefillDonation]);

  const amountValue = useMemo(() => {
    const raw = customAmount.trim() !== '' ? customAmount : selectedAmount !== null ? String(selectedAmount) : '0';
    return Number(raw || 0);
  }, [customAmount, selectedAmount]);

  const amountError = useMemo(() => {
    if (!selectedCampaign || amountValue <= 0) return null;
    const min = Number(selectedCampaign.min_amount ?? 1);
    const max = Number(selectedCampaign.max_amount ?? 5000);
    if (amountValue < min) return `Minimum donation is ${formatCurrencyAmount(min, activeCurrency as any)}.`;
    if (amountValue > max) return `Maximum donation is ${formatCurrencyAmount(max, activeCurrency as any)}.`;
    return null;
  }, [activeCurrency, amountValue, selectedCampaign]);

  const canContinue = Boolean(selectedCampaign && selectedCause && donorName.trim() && donorEmail.trim() && amountValue > 0 && !amountError);
  const loadError = catalogQuery.isError ? extractApiErrorMessage(catalogQuery.error, 'Failed to load donation campaigns.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Donation"
        subtitle="Support verified campaigns"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.iconButton} onPress={() => navigation.navigate('DonationHistoryScreen')}>
            <AppIcon ionicon="time-outline" size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroLeft}>
              <Text style={styles.heroLabel}>Total Donated</Text>
              <Text style={styles.heroValue}>
                {formatCurrencyAmount(Number(summary.total_donated ?? 0), String(summary.total_donated_currency ?? activeCurrency) as any)}
              </Text>
              <Text style={styles.heroSubtitle}>Every donation is committed instantly and tracked with a receipt-ready record.</Text>
            </View>
            <View style={styles.heroBadge}>
              <AppIcon ionicon="heart-outline" size={18} color={colors.white} />
            </View>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Campaigns</Text>
              <Text style={styles.heroStatValue}>{Number(summary.campaigns_supported ?? 0)}</Text>
            </View>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Donations</Text>
              <Text style={styles.heroStatValue}>{Number(summary.donations_count ?? 0)}</Text>
            </View>
          </View>
        </LinearGradient>

        {catalogQuery.isLoading ? (
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Loading live donation campaigns...</Text>
            </View>
          </Card>
        ) : null}
        {loadError ? (
          <Card>
            <Text style={styles.errorText}>{loadError}</Text>
          </Card>
        ) : null}
        {formError ? (
          <Card>
            <Text style={styles.errorText}>{formError}</Text>
          </Card>
        ) : null}

        {!!campaigns.length && (
          <Card>
            <Text style={styles.sectionTitle}>Choose Campaign</Text>
            <View style={styles.campaignGrid}>
              {campaigns.map((campaign) => {
                const active = selectedCampaign?.id === campaign.id;
                const tint = campaign.color ?? colors.primary;
                return (
                  <Pressable
                    key={campaign.id}
                    style={[styles.campaignCard, active && styles.campaignCardActive, active && { borderColor: tint }]}
                    onPress={() => setSelectedCampaignId(campaign.id)}
                  >
                    <View style={[styles.campaignIcon, { backgroundColor: `${tint}1A`, borderColor: tint }]}>
                      <AppIcon ionicon={(campaign.icon || 'heart-outline') as any} size={18} color={tint} />
                    </View>
                    <Text style={styles.campaignName}>{campaign.name}</Text>
                    <Text style={styles.campaignMeta}>{campaign.focus || 'General Support'}</Text>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, Number(campaign.progress_percentage ?? 0)))}%`, backgroundColor: tint }]} />
                    </View>
                    <Text style={styles.progressText}>
                      {formatCurrencyAmount(Number(campaign.raised_amount ?? 0), String(campaign.currency ?? 'USD') as any)} raised
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedCampaign?.summary ? <Text style={styles.helperText}>{selectedCampaign.summary}</Text> : null}
            {selectedCampaign?.impact_copy ? <Text style={styles.impactText}>{selectedCampaign.impact_copy}</Text> : null}
          </Card>
        )}

        <Card>
          <Text style={styles.sectionTitle}>Donor Details</Text>
          <Input label="Donor Name" placeholder="Enter your name" value={donorName} onChangeText={setDonorName} />
          <Input label="Email" placeholder="Enter your email" keyboardType="email-address" value={donorEmail} onChangeText={setDonorEmail} />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Cause</Text>
          <View style={styles.chipRow}>
            {causeOptions.map((cause) => (
              <Chip key={cause} label={cause} selected={selectedCause === cause} onPress={() => setSelectedCause(cause)} />
            ))}
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Amount</Text>
          <View style={styles.chipRow}>
            {quickAmounts.map((amount) => (
              <Chip
                key={amount}
                label={formatCurrencyAmount(amount, activeCurrency as any)}
                selected={selectedAmount === amount && customAmount.trim() === ''}
                onPress={() => {
                  setSelectedAmount(amount);
                  setCustomAmount('');
                }}
              />
            ))}
          </View>
          <Input
            label="Custom Amount"
            placeholder="Enter donation amount"
            keyboardType="numeric"
            value={customAmount}
            onChangeText={(value) => {
              setCustomAmount(value);
              if (value.trim() !== '') setSelectedAmount(null);
            }}
            errorText={amountError ?? undefined}
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Campaign</Text>
            <Text style={styles.summaryValue}>{selectedCampaign?.name ?? 'Select a campaign'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Cause</Text>
            <Text style={styles.summaryValue}>{selectedCause || 'Select a cause'}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet Debit</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(amountValue, activeCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Platform Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(0, activeCurrency as any)}</Text>
          </View>
          <Text style={styles.helperText}>A live quote, campaign receive amount, and impact estimate will be confirmed on the next screen.</Text>
        </Card>

        {recentDonations.length ? (
          <Card>
            <Text style={styles.sectionTitle}>Recent Donations</Text>
            {recentDonations.map((item, index) => (
              <Pressable
                key={`${item.reference ?? item.tx_ref ?? index}`}
                style={styles.recentCard}
                onPress={() =>
                  navigation.navigate('DonationTransactionDetailsScreen', {
                    reference: String(item.reference ?? item.trx ?? ''),
                    donation: item,
                  })
                }
              >
                <View style={styles.recentInfo}>
                  <Text style={styles.recentTitle}>{item.campaign_name ?? item.campaign ?? 'Campaign'}</Text>
                  <Text style={styles.recentSubtitle}>{item.cause ?? item.details ?? 'Donation committed'}</Text>
                </View>
                <View style={styles.recentRight}>
                  <Text style={styles.recentAmount}>
                    {formatCurrencyAmount(Number(item.source_total_debit ?? item.amount ?? 0), String(item.source_currency ?? activeCurrency) as any)}
                  </Text>
                  <Text style={styles.recentUse}>View</Text>
                </View>
              </Pressable>
            ))}
          </Card>
        ) : null}

        <Button
          label="Continue to Review"
          disabled={!canContinue}
          onPress={() => {
            if (!canContinue || !selectedCampaign) {
              setFormError('Complete the campaign, donor, and amount fields to continue.');
              return;
            }

            setFormError(null);
            navigation.navigate('DonationReviewScreen', {
              campaign: selectedCampaign,
              cause: selectedCause,
              amount: amountValue,
              donorName: donorName.trim(),
              donorEmail: donorEmail.trim(),
              currency: activeCurrency,
            });
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.m, paddingBottom: spacing.xxl },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surface : colors.white,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroCard: { borderRadius: 20, padding: spacing.l, marginBottom: spacing.m },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m },
    heroLeft: { flex: 1 },
    heroLabel: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.8)', marginBottom: spacing.xs },
    heroValue: { fontFamily: fonts.bold, fontSize: 24, color: colors.white, marginBottom: spacing.xs },
    heroSubtitle: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.88)' },
    heroBadge: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroStats: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    heroStat: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, padding: spacing.s },
    heroStatLabel: { fontFamily: fonts.regular, fontSize: 11, color: 'rgba(255,255,255,0.78)', marginBottom: 2 },
    heroStatValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.white },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body, marginTop: spacing.s },
    impactText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary, marginTop: spacing.s },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    campaignGrid: { gap: spacing.s },
    campaignCard: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    campaignCardActive: {
      backgroundColor: isDark ? colors.background : colors.white,
      shadowColor: '#000',
      shadowOpacity: isDark ? 0 : 0.06,
      shadowOffset: { width: 0, height: 6 },
      shadowRadius: 14,
      elevation: 2,
    },
    campaignIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.s,
    },
    campaignName: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    campaignMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: 2 },
    progressTrack: {
      width: '100%',
      height: 8,
      borderRadius: 999,
      backgroundColor: isDark ? colors.background : colors.borderLight,
      overflow: 'hidden',
      marginTop: spacing.s,
      marginBottom: spacing.xs,
    },
    progressFill: { height: '100%', borderRadius: 999 },
    progressText: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.body },
    summaryValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, maxWidth: '58%', textAlign: 'right' },
    recentCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    recentInfo: { flex: 1, minWidth: 0, marginRight: spacing.s },
    recentTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    recentSubtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: 2 },
    recentRight: { alignItems: 'flex-end' },
    recentAmount: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
    recentUse: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary, marginTop: 2 },
  });
