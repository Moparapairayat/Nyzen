import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

export function DonationTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.id ?? params.donation?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['donation-details', reference],
    queryFn: () => userService.getDonationDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const donation = useMemo(
    () =>
      detailsQuery.data?.donation && typeof detailsQuery.data.donation === 'object'
        ? detailsQuery.data.donation
        : (params.donation ?? {}),
    [detailsQuery.data?.donation, params.donation],
  );

  const sourceCurrency = String(donation.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(donation.payout_currency ?? donation.campaign_currency ?? 'USD').trim().toUpperCase() || 'USD';
  const timeline = useMemo(() => normalizeBankTransferTimeline(donation.timeline), [donation.timeline]);
  const transactionReference = String(donation.reference ?? reference).trim();

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: donation.source_total_debit ?? donation.amount,
          charge: donation.source_fee ?? donation.charge ?? 0,
          total: donation.source_total_debit ?? donation.amount,
          transactionType: 'Donation',
          transaction_id: transactionReference,
          method: 'Campaign Donation',
          bank: donation.campaign_name,
          account: donation.organization_name,
          reference: transactionReference,
          note: donation.cause ? `Cause: ${donation.cause}` : undefined,
          status: donation.status_text ?? donation.status ?? 'Committed',
          date: donation.created_at,
        },
        sourceCurrency,
        [
          { label: 'Campaign', value: String(donation.campaign_name ?? '').trim() },
          { label: 'Campaign Receives', value: formatCurrencyAmount(Number(donation.recipient_gets ?? donation.payout_amount ?? 0), payoutCurrency as any) },
          { label: 'Wallet Debit', value: formatCurrencyAmount(Number(donation.source_total_debit ?? donation.amount ?? 0), sourceCurrency as any) },
          ...(donation.fx_label ? [{ label: 'FX Rate', value: String(donation.fx_label) }] : []),
          ...(donation.impact_summary ? [{ label: 'Impact', value: String(donation.impact_summary) }] : []),
        ],
      ),
    [donation, payoutCurrency, sourceCurrency, transactionReference],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Donation Details" subtitle={String(donation.status_text ?? 'Committed')} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !donation.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading donation details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !donation.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load donation details.')}</Text>
          </View>
        ) : null}

        {transactionReference ? (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>{String(donation.campaign_name ?? 'Campaign Donation')}</Text>
              <Text style={styles.heroSubtitle}>{String(donation.campaign_focus ?? donation.cause ?? 'Donation committed')}</Text>
            </View>

            {timeline.length ? <BankTransferTimelineCard title="Donation Timeline" steps={timeline} /> : null}

            {donation.campaign_raised_amount ? (
              <View style={styles.progressCard}>
                <Text style={styles.progressTitle}>Campaign Progress</Text>
                <Text style={styles.progressText}>
                  {formatCurrencyAmount(Number(donation.campaign_raised_amount ?? 0), String(donation.campaign_currency ?? payoutCurrency) as any)} raised
                  {donation.campaign_target_amount ? ` of ${formatCurrencyAmount(Number(donation.campaign_target_amount ?? 0), String(donation.campaign_currency ?? payoutCurrency) as any)}` : ''}
                </Text>
              </View>
            ) : null}

            <SuccessDetailsCard details={details} />
            <ReceiptActions details={details} transactionReference={transactionReference} />

            <View style={styles.actionRow}>
              <Button
                label="Donate Again"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('DonationScreen', {
                    prefillDonation: {
                      campaign_id: donation.campaign_id,
                      cause: donation.cause,
                      donor_name: donation.donor_name,
                      donor_email: donation.donor_email,
                      amount: donation.source_total_debit ?? donation.amount,
                    },
                  })
                }
              />
              <Button label="Back to History" onPress={() => navigation.navigate('DonationHistoryScreen')} />
            </View>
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
    content: { flexGrow: 1, padding: spacing.l, paddingBottom: spacing.xxl },
    centerState: { alignItems: 'center', justifyContent: 'center', gap: spacing.s, paddingVertical: spacing.xxl },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, textAlign: 'center' },
    heroCard: {
      width: '100%',
      borderRadius: 18,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
      marginBottom: spacing.m,
    },
    heroTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
    heroSubtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: spacing.xs },
    progressCard: {
      width: '100%',
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginBottom: spacing.m,
    },
    progressTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.xs },
    progressText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
