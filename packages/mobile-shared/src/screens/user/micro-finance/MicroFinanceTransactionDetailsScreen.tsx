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
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';

function fallbackTimeline(microfinance: Record<string, any>, params: Record<string, any>) {
  return [
    {
      code: 'submitted',
      label: 'Submitted',
      description: 'NyZen received and secured your microfinance payment request.',
      at: microfinance.created_at ?? params.created_at ?? null,
      state: 'done',
    },
    {
      code: 'member_validation',
      label: 'Member Validation',
      description: 'Member profile and institution references are being verified.',
      at: null,
      state: String(microfinance.status ?? '').toLowerCase().includes('fail') ? 'failed' : 'active',
    },
    {
      code: 'branch_processing',
      label: 'Branch Processing',
      description: 'The selected branch operations team will process the submitted payment request.',
      at: null,
      state: 'todo',
    },
    {
      code: 'completed',
      label: 'Completed',
      description: microfinance.settlement_eta ?? 'The institution will confirm settlement after branch posting.',
      at: null,
      state: 'todo',
    },
  ];
}

export function MicroFinanceTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = String(params.reference ?? params.id ?? params.microfinance?.reference ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['microfinance-details', reference],
    queryFn: () => userService.getMicrofinanceDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const microfinance = useMemo(
    () =>
      detailsQuery.data?.micro_finance && typeof detailsQuery.data.micro_finance === 'object'
        ? detailsQuery.data.micro_finance
        : (params.microfinance ?? {}),
    [detailsQuery.data?.micro_finance, params.microfinance],
  );

  const activeCurrency =
    String(microfinance.source_currency ?? microfinance.currency ?? params.currency ?? getActiveCurrency()).toUpperCase() ||
    getActiveCurrency();
  const payoutCurrency = String(microfinance.payout_currency ?? params.payoutCurrency ?? 'BDT').toUpperCase() || 'BDT';
  const tone = useMemo(() => {
    const normalized = String(microfinance.status ?? microfinance.status_text ?? '').toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject')) {
      return { icon: 'close-circle-outline' as const, color: colors.danger, bg: 'rgba(220, 38, 38, 0.12)' };
    }
    if (normalized.includes('pending') || normalized.includes('review') || normalized.includes('process')) {
      return { icon: 'time-outline' as const, color: colors.warning, bg: 'rgba(180, 83, 9, 0.12)' };
    }
    return { icon: 'checkmark-circle-outline' as const, color: colors.success, bg: 'rgba(21, 128, 61, 0.12)' };
  }, [colors.danger, colors.success, colors.warning, microfinance.status, microfinance.status_text]);

  const timeline = useMemo(() => {
    const normalized = normalizeBankTransferTimeline(microfinance.timeline);
    return normalized.length ? normalized : fallbackTimeline(microfinance, params);
  }, [microfinance, params]);

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: microfinance.source_amount ?? microfinance.amount,
          charge: microfinance.source_fee ?? microfinance.fee ?? microfinance.charge,
          total: microfinance.source_total_debit ?? microfinance.total_amount,
          transactionType: 'Microfinance Payment',
          transaction_id: microfinance.reference ?? reference,
          method: microfinance.payment_type,
          bank: microfinance.provider_name ?? microfinance.provider ?? microfinance.provider_code,
          account: microfinance.member_id,
          reference: microfinance.reference ?? reference,
          note: microfinance.branch_name ? `Branch: ${microfinance.branch_name}` : undefined,
          status: microfinance.status_text ?? microfinance.status ?? 'Processing',
          date: microfinance.created_at,
        },
        activeCurrency,
        [
          { label: 'Institution', value: String(microfinance.provider_name ?? microfinance.provider ?? '').trim() },
          { label: 'Member Name', value: String(microfinance.member_name ?? '').trim() },
          { label: 'Payment Type', value: String(microfinance.payment_type_label ?? microfinance.payment_type ?? '').trim() },
          { label: 'Registered Mobile', value: String(microfinance.masked_mobile_number ?? microfinance.mobile_number ?? '').trim() },
          { label: 'National ID', value: String(microfinance.masked_national_id ?? microfinance.national_id ?? '').trim() },
          { label: 'Branch', value: String(microfinance.branch_name ?? '').trim() },
          {
            label: 'Institution Receives',
            value: formatCurrencyAmount(
              Number(microfinance.recipient_gets ?? microfinance.payout_amount ?? microfinance.amount ?? 0),
              payoutCurrency as any,
            ),
          },
          {
            label: 'Wallet Debit',
            value: formatCurrencyAmount(
              Number(microfinance.source_total_debit ?? microfinance.total_amount ?? microfinance.amount ?? 0),
              activeCurrency as any,
            ),
          },
          ...(microfinance.fx_label ? [{ label: 'FX Rate', value: String(microfinance.fx_label) }] : []),
          ...(microfinance.settlement_eta ? [{ label: 'Settlement ETA', value: String(microfinance.settlement_eta) }] : []),
        ],
      ),
    [activeCurrency, microfinance, payoutCurrency, reference],
  );

  const providerName = String(microfinance.provider_name ?? microfinance.provider ?? 'Institution').trim();
  const memberName = String(microfinance.member_name ?? '').trim();
  const statusNote = String(microfinance.last_status_note ?? '').trim();
  const statusUpdatedAt = String(microfinance.last_status_update_at ?? '').trim();

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Microfinance Details"
        subtitle={String(microfinance.status_text ?? 'Processing').trim()}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !microfinance.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading microfinance payment details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !microfinance.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load microfinance payment details.')}</Text>
          </View>
        ) : null}

        {microfinance.reference ? (
          <>
            <View style={[styles.statusHero, { backgroundColor: tone.bg }]}>
              <AppIcon ionicon={tone.icon} size={22} color={tone.color} />
              <View style={styles.statusHeroBody}>
                <Text style={styles.statusHeroTitle}>{microfinance.status_text ?? 'Processing'}</Text>
                <Text style={styles.statusHeroText}>
                  {providerName}
                  {memberName ? ` | ${memberName}` : ''}
                </Text>
              </View>
            </View>

            <View style={styles.summaryGrid}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Institution Receives</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(
                    Number(microfinance.recipient_gets ?? microfinance.payout_amount ?? microfinance.amount ?? 0),
                    payoutCurrency as any,
                  )}
                </Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(
                    Number(microfinance.source_total_debit ?? microfinance.total_amount ?? microfinance.amount ?? 0),
                    activeCurrency as any,
                  )}
                </Text>
              </View>
            </View>

            {statusNote ? (
              <View style={styles.noteCard}>
                <Text style={styles.noteTitle}>Operational Update</Text>
                <Text style={styles.noteText}>{statusNote}</Text>
                {statusUpdatedAt ? <Text style={styles.noteTime}>{new Date(statusUpdatedAt).toLocaleString()}</Text> : null}
              </View>
            ) : null}

            <BankTransferTimelineCard title="Payment Timeline" steps={timeline} />
            <SuccessDetailsCard details={details} />
            <ReceiptActions details={details} transactionReference={String(microfinance.reference ?? reference)} />

            <View style={styles.actionRow}>
              <Button
                label="Repeat Payment"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('MicroFinanceScreen', {
                    prefillProfile: {
                      provider_id: microfinance.provider_id,
                      payment_type: microfinance.payment_type,
                      member_id: microfinance.member_id,
                      member_name: microfinance.member_name,
                      mobile_number: microfinance.mobile_number,
                      national_id: microfinance.national_id,
                      branch_name: microfinance.branch_name,
                      amount: microfinance.recipient_gets ?? microfinance.payout_amount,
                    },
                  })
                }
              />
              <Button label="Back to History" variant="secondary" onPress={() => navigation.navigate('MicroFinanceHistoryScreen')} />
              <Button label="New Payment" onPress={() => navigation.navigate('MicroFinanceScreen')} />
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
    summaryGrid: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.m },
    summaryCard: {
      flex: 1,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body, marginBottom: spacing.xs },
    summaryValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    noteCard: {
      borderRadius: 16,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.24)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
      marginBottom: spacing.m,
    },
    noteTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    noteText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    noteTime: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted, marginTop: spacing.s },
    actionRow: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
