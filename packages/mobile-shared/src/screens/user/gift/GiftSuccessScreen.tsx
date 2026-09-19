import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { BankTransferTimelineCard, normalizeBankTransferTimeline } from '../bank-transfer/BankTransferTimelineCard';
import { brandGradient } from './types';

export function GiftSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = (route.params ?? {}) as Record<string, any>;
  const gift = params.gift_card ?? {};
  const preview = params.preview ?? {};
  const transaction = params.transaction ?? {};
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const sourceCurrency = String(gift.source_currency ?? preview.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const recipientCurrency = String(gift.recipient_currency ?? preview.recipient_currency ?? sourceCurrency).trim().toUpperCase() || sourceCurrency;
  const reference = String(gift.reference ?? transaction.reference ?? gift.transaction_id ?? '').trim();
  const providerReference = String(gift.provider_transaction_id ?? '').trim();
  const statusText = String(gift.status_text ?? gift.status ?? 'Issued').trim() || 'Issued';
  const isPending = statusText.toLowerCase().includes('pending') || statusText.toLowerCase().includes('process');
  const title = isPending ? 'Gift Card Submitted' : 'Gift Card Issued';
  const subtitle = isPending
    ? 'NyZen submitted your digital gift card order. Delivery will follow the current processing timeline.'
    : 'Your digital gift card was issued and delivered to the selected email address.';
  const timeline = useMemo(() => normalizeBankTransferTimeline(gift.timeline), [gift.timeline]);
  const details = buildSuccessDetails(
    {
      amount: gift.source_amount ?? preview.source_amount,
      charge: gift.source_fee ?? preview.source_fee,
      total: gift.source_total_debit ?? preview.source_total_debit,
      transactionType: 'Gift Card',
      transaction_id: reference,
      method: 'Digital Gift Card',
      account: gift.recipient_email,
      reference: providerReference || reference,
      status: statusText,
      date: gift.created_at,
      note: gift.note,
    },
    sourceCurrency,
    [
      { label: 'Brand', value: String(gift.brand_name ?? preview.brand_name ?? '').trim() },
      { label: 'Product', value: String(gift.product_name ?? preview.product_name ?? '').trim() },
      { label: 'Recipient', value: String(gift.recipient_name ?? preview.recipient_name ?? '').trim() },
      { label: 'Delivered To', value: String(gift.recipient_email ?? preview.recipient_email ?? '').trim() },
      { label: 'Recipient Gets', value: formatCurrencyAmount(Number(gift.recipient_total ?? preview.recipient_total ?? 0), recipientCurrency as any) },
      { label: 'Wallet Debit', value: formatCurrencyAmount(Number(gift.source_total_debit ?? preview.source_total_debit ?? 0), sourceCurrency as any) },
      ...(providerReference ? [{ label: 'Provider Ref', value: providerReference }] : []),
      ...(gift.delivery_eta ? [{ label: 'Delivery ETA', value: String(gift.delivery_eta) }] : []),
      ...(gift.redeem_instruction ? [{ label: 'Redeem', value: String(gift.redeem_instruction) }] : []),
    ],
  );
  const heroGradient = brandGradient(`${gift.brand_name ?? preview.brand_name ?? ''}`);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Gift Card" subtitle={isPending ? 'Submitted' : 'Issued'} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <AppIcon ionicon={isPending ? 'time-outline' : 'gift-outline'} size={54} color={isPending ? colors.warning : colors.success} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        <View style={[styles.deliveryCard, { backgroundColor: isDark ? colors.surface : colors.surfaceAlt }]}>
          <View style={styles.deliveryHeader}>
            <Text style={styles.deliveryTitle}>Delivery Email</Text>
            <Text style={styles.deliveryStatus}>{statusText}</Text>
          </View>
          <Text style={styles.deliveryValue}>{String(gift.recipient_email ?? preview.recipient_email ?? 'No recipient email')}</Text>
          <Text style={styles.deliveryMeta}>
            {String(gift.recipient_name ?? preview.recipient_name ?? 'Recipient')} - {formatCurrencyAmount(Number(gift.recipient_total ?? preview.recipient_total ?? 0), recipientCurrency as any)}
          </Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Text style={styles.heroBrand}>{String(gift.brand_name ?? preview.brand_name ?? 'Gift Card')}</Text>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{String(gift.country_code ?? preview.country_code ?? 'DIGITAL')}</Text>
            </View>
          </View>
          <Text style={styles.heroAmount}>{formatCurrencyAmount(Number(gift.recipient_total ?? preview.recipient_total ?? 0), recipientCurrency as any)}</Text>
          <Text style={styles.heroSub}>{String(gift.product_name ?? preview.product_name ?? 'Digital gift card')}</Text>
          <View style={styles.heroStripe}>
            <Text style={styles.heroStripeLabel}>Wallet Debit</Text>
            <Text style={styles.heroStripeValue}>{formatCurrencyAmount(Number(gift.source_total_debit ?? preview.source_total_debit ?? 0), sourceCurrency as any)}</Text>
          </View>
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <View style={[styles.heroGradient, { backgroundColor: heroGradient[0] }]} />
          </View>
        </View>

        {timeline.length ? <BankTransferTimelineCard title="Gift Delivery Timeline" steps={timeline} /> : null}

        <SuccessDetailsCard title="Gift Transaction Details" details={details} />
        <ReceiptActions details={details} transactionReference={reference} />

        <View style={styles.actions}>
          <Button label="View Gift History" onPress={() => navigation.navigate('GiftHistoryScreen')} />
          <Button
            label="Buy Another Gift"
            variant="secondary"
            onPress={() =>
              navigation.navigate('GiftScreen', {
                countryCode: gift.country_code ?? preview.country_code,
                productId: gift.product_id ?? preview.product_id,
              })
            }
          />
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
      width: 92,
      height: 92,
      borderRadius: 46,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      marginBottom: spacing.m,
    },
    title: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
    subtitle: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body, textAlign: 'center' },
    deliveryCard: {
      width: '100%',
      borderRadius: 18,
      padding: spacing.m,
      marginTop: spacing.m,
      marginBottom: spacing.m,
    },
    deliveryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s },
    deliveryTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    deliveryStatus: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
    deliveryValue: { marginTop: spacing.s, fontFamily: fonts.bold, fontSize: 15, color: colors.text },
    deliveryMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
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
    heroBrand: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, flex: 1 },
    heroBadge: {
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: isDark ? colors.background : colors.primarySoft,
    },
    heroBadgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
    heroAmount: { marginTop: spacing.m, fontFamily: fonts.bold, fontSize: 26, color: colors.text },
    heroSub: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    heroStripe: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: isDark ? colors.border : colors.borderLight,
    },
    heroStripeLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    heroStripeValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    heroGradient: {
      position: 'absolute',
      width: 120,
      height: 120,
      borderRadius: 60,
      opacity: 0.08,
      right: -24,
      top: -18,
    },
    actions: { width: '100%', marginTop: spacing.m, gap: spacing.s },
  });
