import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';
import { brandGradient, GiftHistoryRecord, resolveStatusTone } from './types';

export function GiftDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const initialRecord = ((params.record ?? {}) as GiftHistoryRecord);
  const reference = String(params.reference ?? initialRecord.reference ?? initialRecord.transaction_id ?? '').trim();

  const detailsQuery = useQuery({
    queryKey: ['gift-card-details', reference],
    queryFn: () => userService.getGiftCardDetails(reference),
    enabled: Boolean(reference),
    staleTime: 20_000,
  });

  const gift = useMemo(
    () => ((detailsQuery.data?.gift_card && typeof detailsQuery.data.gift_card === 'object') ? (detailsQuery.data.gift_card as GiftHistoryRecord) : initialRecord),
    [detailsQuery.data?.gift_card, initialRecord],
  );

  const sourceCurrency = String(gift.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const recipientCurrency = String(gift.recipient_currency ?? gift.source_currency ?? sourceCurrency).trim().toUpperCase() || sourceCurrency;
  const tone = resolveStatusTone(gift.status_text || gift.status || 'Issued');
  const statusColor = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.danger;
  const statusIcon = tone === 'success' ? 'checkmark-circle-outline' : tone === 'warning' ? 'time-outline' : 'alert-circle-outline';
  const timeline = useMemo(() => normalizeBankTransferTimeline(gift.timeline), [gift.timeline]);
  const details = buildSuccessDetails(
    {
      amount: gift.source_amount,
      charge: gift.source_fee,
      total: gift.source_total_debit,
      transactionType: 'Gift Card',
      transaction_id: gift.reference || gift.transaction_id,
      method: 'Digital Gift Card',
      account: gift.recipient_email,
      reference: gift.provider_transaction_id || gift.reference,
      status: gift.status_text || gift.status || 'Issued',
      date: gift.created_at,
      note: gift.note,
    },
    sourceCurrency,
    [
      { label: 'Brand', value: String(gift.brand_name ?? '').trim() },
      { label: 'Product', value: String(gift.product_name ?? '').trim() },
      { label: 'Country', value: String(gift.country_name ?? gift.country_code ?? '').trim() },
      { label: 'Mode', value: String(gift.mode ?? '').replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) },
      { label: 'Sender', value: String(gift.sender_name ?? gift.sender_email ?? '').trim() },
      { label: 'Recipient', value: String(gift.recipient_name ?? '').trim() },
      { label: 'Delivered To', value: String(gift.recipient_email ?? '').trim() },
      { label: 'Recipient Gets', value: formatCurrencyAmount(Number(gift.recipient_total ?? 0), recipientCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(Number(gift.source_total_debit ?? 0), sourceCurrency as any) },
      ...(gift.provider_transaction_id ? [{ label: 'Provider Ref', value: String(gift.provider_transaction_id) }] : []),
      ...(gift.delivery_eta ? [{ label: 'Delivery ETA', value: String(gift.delivery_eta) }] : []),
      ...(gift.redeem_instruction ? [{ label: 'Redeem', value: String(gift.redeem_instruction) }] : []),
      ...(gift.occasion ? [{ label: 'Occasion', value: String(gift.occasion) }] : []),
    ],
  );
  const gradient = brandGradient(`${gift.brand_name ?? ''}`);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Gift Card"
        subtitle="Transaction Details"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.isLoading && !gift.reference ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.helperText}>Loading gift card details...</Text>
          </View>
        ) : null}

        {!detailsQuery.isLoading && detailsQuery.isError && !gift.reference ? (
          <View style={styles.centerState}>
            <AppIcon ionicon="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={styles.errorText}>{extractApiErrorMessage(detailsQuery.error, 'Unable to load gift card details.')}</Text>
          </View>
        ) : null}

        {gift.reference ? (
          <>
            <View style={styles.statusHero}>
              <View style={styles.statusIconWrap}>
                <AppIcon ionicon={statusIcon as any} size={22} color={statusColor} />
              </View>
              <View style={styles.statusBody}>
                <Text style={styles.statusTitle}>{gift.status_text || gift.status || 'Issued'}</Text>
                <Text style={styles.statusText}>Ref {gift.reference} - {gift.created_at_diff || 'Recent update'}</Text>
              </View>
            </View>

            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <Text style={styles.heroBrand}>{gift.brand_name || gift.product_name || 'Gift Card'}</Text>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>{gift.country_code || 'DIGITAL'}</Text>
                </View>
              </View>
              <Text style={styles.heroAmount}>{formatCurrencyAmount(Number(gift.recipient_total ?? 0), recipientCurrency as any)}</Text>
              <Text style={styles.heroSub}>{gift.product_name || 'Digital delivery'} - {gift.recipient_email || 'Recipient email pending'}</Text>
              <View style={styles.heroFooter}>
                <View>
                  <Text style={styles.heroFooterLabel}>Wallet Debit</Text>
                  <Text style={styles.heroFooterValue}>{formatCurrencyAmount(Number(gift.source_total_debit ?? 0), sourceCurrency as any)}</Text>
                </View>
                <View>
                  <Text style={styles.heroFooterLabel}>Quantity</Text>
                  <Text style={styles.heroFooterValue}>x{Number(gift.quantity ?? 1)}</Text>
                </View>
              </View>
              <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
                <View style={[styles.heroGlow, { backgroundColor: gradient[0] }]} />
              </View>
            </View>

            {timeline.length ? <BankTransferTimelineCard title="Gift Delivery Timeline" steps={timeline} /> : null}
            <SuccessDetailsCard title="Gift Card Details" details={details} />
            <ReceiptActions details={details} transactionReference={gift.reference} />

            <View style={styles.actions}>
              <Button
                label="Buy This Card Again"
                onPress={() =>
                  navigation.navigate('GiftScreen', {
                    countryCode: gift.country_code,
                    productId: gift.product_id,
                  })
                }
              />
              <Button label="Back to History" variant="secondary" onPress={() => navigation.navigate('GiftHistoryScreen')} />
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
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    statusIconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    statusBody: { flex: 1 },
    statusTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.xs },
    statusText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    heroCard: {
      width: '100%',
      borderRadius: 20,
      padding: spacing.m,
      marginBottom: spacing.m,
      overflow: 'hidden',
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s },
    heroBrand: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    heroBadge: { paddingHorizontal: spacing.s, paddingVertical: 5, borderRadius: 999, backgroundColor: isDark ? colors.background : colors.primarySoft },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
    heroAmount: { marginTop: spacing.m, fontFamily: fonts.bold, fontSize: 26, color: colors.text },
    heroSub: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    heroFooter: {
      marginTop: spacing.m,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroFooterLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.body },
    heroFooterValue: { marginTop: 2, fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    heroGlow: { position: 'absolute', width: 120, height: 120, borderRadius: 60, opacity: 0.08, right: -24, top: -18 },
    actions: { width: '100%', gap: spacing.s, marginTop: spacing.m },
  });
