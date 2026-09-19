import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

export function DonationSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = (route.params ?? {}) as Record<string, any>;
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const donation = params.donation ?? {};
  const campaign = params.campaign ?? {};
  const preview = params.preview ?? {};
  const sourceCurrency = String(params.currency ?? donation.source_currency ?? preview.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(params.payoutCurrency ?? donation.payout_currency ?? preview.payout_currency ?? campaign.currency ?? 'USD').trim().toUpperCase() || 'USD';
  const transactionReference = String(donation.reference ?? donation.trx ?? donation.transaction_id ?? '').trim();
  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(donation.timeline);
    return normalized.length ? normalized : [];
  }, [donation.timeline]);

  const details = buildSuccessDetails(
    {
      amount: donation.source_total_debit ?? donation.amount,
      charge: donation.source_fee ?? donation.charge ?? 0,
      total: donation.source_total_debit ?? donation.total_amount ?? donation.amount,
      transactionType: 'Donation',
      transaction_id: transactionReference,
      method: 'Campaign Donation',
      bank: campaign.name,
      account: campaign.organization_name,
      reference: transactionReference,
      note: donation.cause ? `Cause: ${donation.cause}` : undefined,
      status: donation.status_text ?? donation.status ?? 'Committed',
      date: donation.created_at,
      newBalance: params.new_balance,
    },
    sourceCurrency,
    [
      { label: 'Campaign', value: String(campaign.name ?? donation.campaign_name ?? '').trim() },
      { label: 'Campaign Receives', value: formatCurrencyAmount(Number(donation.recipient_gets ?? preview.recipient_gets ?? 0), payoutCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(Number(donation.source_total_debit ?? preview.total_debit ?? 0), sourceCurrency as any) },
      ...(donation.impact_summary ? [{ label: 'Impact', value: String(donation.impact_summary) }] : []),
      ...(donation.fx_label ? [{ label: 'FX Rate', value: String(donation.fx_label) }] : []),
    ],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Donation" subtitle="Committed" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon="heart-circle-outline" size={58} color={colors.success} />
        </View>
        <Text style={styles.title}>Donation Committed</Text>
        <Text style={styles.subtitle}>
          {formatCurrencyAmount(Number(donation.source_total_debit ?? preview.total_debit ?? 0), sourceCurrency as any)} was committed to {String(campaign.name ?? donation.campaign_name ?? 'the selected campaign')}.
        </Text>

        {timeline.length ? <BankTransferTimelineCard title="Commitment Timeline" steps={timeline} /> : null}

        {campaign.name ? (
          <View style={styles.progressCard}>
            <Text style={styles.progressTitle}>{campaign.name}</Text>
            <Text style={styles.progressText}>
              Campaign total raised: {formatCurrencyAmount(Number(campaign.raised_amount ?? donation.campaign_raised_amount ?? 0), String(campaign.currency ?? donation.campaign_currency ?? payoutCurrency) as any)}
            </Text>
          </View>
        ) : null}

        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />

        <View style={styles.actionRow}>
          <Button label="View History" onPress={() => navigation.navigate('DonationHistoryScreen')} />
          <Button label="Donate Again" variant="secondary" onPress={() => navigation.navigate('DonationScreen')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: spacing.l, alignItems: 'center', justifyContent: 'flex-start' },
    iconWrap: {
      width: 94,
      height: 94,
      borderRadius: 47,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(21, 128, 61, 0.16)' : 'rgba(21, 128, 61, 0.10)',
      marginBottom: spacing.m,
    },
    title: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
    subtitle: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body, textAlign: 'center' },
    progressCard: {
      width: '100%',
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      marginBottom: spacing.m,
    },
    progressTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    progressText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    actionRow: { marginTop: spacing.m, width: '100%', gap: spacing.s },
  });
