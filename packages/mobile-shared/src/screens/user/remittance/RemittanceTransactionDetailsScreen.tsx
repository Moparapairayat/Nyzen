import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

function fallbackTimeline(remittance: Record<string, any>, params: Record<string, any>) {
  return [
    {
      code: 'submitted',
      label: 'Submitted',
      description: 'NyZen received and secured your remittance request.',
      at: remittance.created_at ?? params.created_at ?? null,
      state: 'done',
    },
    {
      code: 'compliance_review',
      label: 'Compliance Review',
      description: 'Recipient details and corridor compliance are being reviewed.',
      at: null,
      state: String(remittance.status ?? '').toLowerCase().includes('fail') ? 'failed' : 'active',
    },
    {
      code: 'partner_processing',
      label: 'Partner Processing',
      description: 'The payout partner will prepare the selected delivery method after approval.',
      at: null,
      state: 'todo',
    },
    {
      code: 'delivered',
      label: 'Delivered',
      description: remittance.settlement_eta ?? 'Expected after partner confirmation.',
      at: null,
      state: 'todo',
    },
  ];
}

export function RemittanceTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.id ?? params.remittance?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['remittance-details', reference],
    queryFn: () => userService.getRemittanceDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const remittance = useMemo(
    () =>
      detailsQuery.data?.remittance && typeof detailsQuery.data.remittance === 'object'
        ? detailsQuery.data.remittance
        : (params.remittance ?? {}),
    [detailsQuery.data?.remittance, params.remittance],
  );
  const activeCurrency = String(remittance.source_currency ?? remittance.currency ?? params.currency ?? getActiveCurrency()).toUpperCase();
  const payoutCurrency = String(remittance.payout_currency ?? params.payoutCurrency ?? activeCurrency).toUpperCase();
  const tone = useMemo(() => {
    const normalized = String(remittance.status ?? remittance.status_text ?? '').toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject')) {
      return { icon: 'close-circle-outline' as const, color: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
    }
    if (normalized.includes('pending') || normalized.includes('review') || normalized.includes('process')) {
      return { icon: 'time-outline' as const, color: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
    }
    return { icon: 'checkmark-circle-outline' as const, color: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
  }, [colors.danger, colors.success, colors.warning, remittance.status, remittance.status_text]);

  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(remittance.timeline);
    return normalized.length ? normalized : fallbackTimeline(remittance, params);
  }, [params, remittance]);

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: remittance.source_amount ?? remittance.amount,
          charge: remittance.source_fee ?? remittance.fee ?? remittance.charge,
          total: remittance.source_total_debit ?? remittance.total_amount,
          transactionType: 'Remittance',
          transaction_id: remittance.reference ?? reference,
          method: remittance.delivery_method_label,
          reference: remittance.reference ?? reference,
          note: remittance.note,
          status: remittance.status_text ?? remittance.status ?? 'Pending Review',
          date: remittance.created_at,
        },
        activeCurrency,
        [
          { label: 'Recipient', value: String(remittance.recipient_name ?? '').trim() },
          { label: 'Destination', value: String(remittance.corridor_country ?? remittance.country ?? '').trim() },
          {
            label: 'Recipient Gets',
            value: formatCurrencyAmount(remittance.recipient_gets ?? remittance.payout_amount ?? 0, payoutCurrency as any),
          },
          {
            label: 'Wallet Debit',
            value: formatCurrencyAmount(remittance.source_total_debit ?? remittance.total_amount ?? 0, activeCurrency as any),
          },
          ...(remittance.fx_label ? [{ label: 'FX Rate', value: String(remittance.fx_label) }] : []),
          ...(remittance.masked_payout_account ? [{ label: 'Payout Account', value: String(remittance.masked_payout_account) }] : []),
          ...(remittance.payout_provider ? [{ label: 'Payout Provider', value: String(remittance.payout_provider) }] : []),
          { label: 'Settlement ETA', value: String(remittance.settlement_eta ?? 'Manual remittance queue') },
        ],
      ),
    [activeCurrency, payoutCurrency, reference, remittance],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Remittance Details"
        subtitle={String(remittance.status_text ?? 'Processing').trim()}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !remittance.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading remittance details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !remittance.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load remittance details.')}</Text>
          </View>
        ) : null}

        {remittance.reference ? (
          <>
            <View style={[styles.statusHero, { backgroundColor: tone.bg }]}>
              <AppIcon ionicon={tone.icon} size={22} color={tone.color} />
              <View style={styles.statusHeroBody}>
                <Text style={styles.statusHeroTitle}>{remittance.status_text ?? 'Pending Review'}</Text>
                <Text style={styles.statusHeroText}>Ref {remittance.reference} | {remittance.created_at_diff ?? 'Recent update'}</Text>
              </View>
            </View>

            <BankTransferTimelineCard title="Remittance Timeline" steps={timeline} />
            <SuccessDetailsCard details={details} />
            <ReceiptActions details={details} transactionReference={String(remittance.reference ?? reference)} />

            <View style={styles.actionRow}>
              <Button
                label="Repeat Transfer"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('RemittanceDetailsScreen', {
                    corridor: {
                      id: remittance.corridor_id ?? 'rm-1',
                      country: remittance.corridor_country ?? remittance.country ?? 'Bangladesh',
                      country_code: remittance.corridor_country_code ?? 'BD',
                      currency: payoutCurrency,
                      payout_currency: payoutCurrency,
                      rate: remittance.fx_label ?? `1 ${activeCurrency} = 1.0000 ${payoutCurrency}`,
                      eta: remittance.settlement_eta ?? 'Processing within 2 hours',
                      color: '#16A34A',
                      supported_delivery_methods: [remittance.delivery_method ?? 'BANK_DEPOSIT'],
                      default_delivery_method: remittance.delivery_method ?? 'BANK_DEPOSIT',
                    },
                    deliveryMethodCode: remittance.delivery_method ?? 'BANK_DEPOSIT',
                    sourceCurrency: activeCurrency,
                    selectedBeneficiary: remittance.saved_beneficiary ?? null,
                    prefillRecipient: {
                      recipient_name: remittance.recipient_name,
                      recipient_phone: remittance.recipient_phone,
                      recipient_address: remittance.recipient_address,
                      payout_provider: remittance.payout_provider,
                      payout_account: remittance.payout_account,
                      purpose: remittance.purpose,
                    },
                  })
                }
              />
              <Button label="Back to History" variant="secondary" onPress={() => navigation.navigate('RemittanceHistoryScreen')} />
              <Button label="New Remittance" onPress={() => navigation.navigate('RemittanceScreen')} />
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
    statusHero: {
      width: '100%',
      borderRadius: 18,
      padding: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    statusHeroBody: { flex: 1 },
    statusHeroTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.xs },
    statusHeroText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
