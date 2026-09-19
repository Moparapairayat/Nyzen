import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';
import { launchTransactionProcessing } from '../system/transactionProcessing';
import { brandGradient, GiftFlowPayload, GiftPreview } from './types';

export function GiftReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const payload = (route.params ?? {}) as GiftFlowPayload;
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(`gift-card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: [
      'gift-card-preview',
      payload.country?.code,
      payload.product?.product_id,
      payload.mode,
      payload.amount,
      payload.quantity,
      payload.currency,
      payload.senderEmail,
      payload.recipientEmail,
    ],
    queryFn: () =>
      userService.getGiftCardPreview({
        country_code: payload.country.code,
        product_id: payload.product.product_id,
        mode: payload.mode,
        sender_name: payload.senderName,
        sender_email: payload.senderEmail,
        recipient_name: payload.recipientName,
        recipient_email: payload.recipientEmail,
        occasion: payload.occasion,
        note: payload.message,
        amount: payload.amount,
        quantity: payload.quantity,
        currency: payload.currency,
      }),
    staleTime: 20_000,
    retry: false,
  });

  const preview = (previewQuery.data?.preview ?? {}) as GiftPreview;
  const previewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your gift card quote.')
    : null;
  const gradient = brandGradient(`${payload.product?.brand_name ?? ''} ${payload.product?.category_name ?? ''}`);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Gift Card" subtitle="Review & Confirm" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTop}>
            <Text style={styles.heroBrand}>{payload.product?.brand_name ?? 'Gift Card'}</Text>
            <View style={styles.heroIcon}>
              <AppIcon ionicon="gift-outline" size={18} color={colors.white} />
            </View>
          </View>
          <Text style={styles.heroAmount}>
            {formatCurrencyAmount(Number(preview.recipient_total ?? payload.amount * payload.quantity), (preview.recipient_currency || payload.product?.recipient_currency_code || payload.currency) as any)}
          </Text>
          <Text style={styles.heroSub}>
            {payload.mode === 'Buy for Myself' ? 'Delivered to your own email' : `Recipient: ${payload.recipientEmail}`}
          </Text>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>Gift Setup</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Country</Text>
            <Text style={styles.summaryValue}>{payload.country?.name}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Product</Text>
            <Text style={styles.summaryValue}>{payload.product?.name}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Mode</Text>
            <Text style={styles.summaryValue}>{payload.mode}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recipient</Text>
            <Text style={styles.summaryValue}>{payload.mode === 'Buy for Myself' ? payload.senderEmail : payload.recipientEmail}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Occasion</Text>
            <Text style={styles.summaryValue}>{payload.occasion}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Live Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Preparing live gift card quote...</Text>
            </View>
          ) : null}
          {previewError ? <Text style={styles.errorText}>{previewError}</Text> : null}
          {!previewQuery.isLoading && !previewError ? (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Recipient Gets</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(preview.recipient_total ?? 0), (preview.recipient_currency || payload.product?.recipient_currency_code || payload.currency) as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(preview.source_total_debit ?? 0), (preview.source_currency || payload.currency) as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Service Fee</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(preview.source_fee ?? 0), (preview.source_currency || payload.currency) as any)}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Balance After Purchase</Text>
                <Text style={styles.summaryValue}>
                  {formatCurrencyAmount(Number(preview.wallet_balance_after ?? 0), (preview.source_currency || payload.currency) as any)}
                </Text>
              </View>
              {preview.fx_label ? (
                <View style={styles.infoRow}>
                  <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.body} />
                  <Text style={styles.infoText}>{preview.fx_label}</Text>
                </View>
              ) : null}
              {preview.redeem_instruction ? (
                <View style={styles.infoRow}>
                  <AppIcon ionicon="information-circle-outline" size={16} color={colors.primary} />
                  <Text style={styles.infoText}>{preview.redeem_instruction}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorize with PIN</Text>
          <TextInput
            style={styles.pinInput}
            placeholder="Enter your transaction PIN"
            placeholderTextColor={colors.muted}
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          <Text style={styles.helperText}>NyZen will issue this digital gift card immediately after successful authorization.</Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label="Confirm Gift Card Purchase"
          disabled={!pin.trim() || previewQuery.isLoading || Boolean(previewError)}
          onPress={() => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            launchTransactionProcessing(navigation, {
              title: 'Issuing Gift Card',
              subtitle: 'NyZen is verifying the live quote and issuing your digital gift card securely.',
              accent: colors.primary,
              steps: ['Securing order', 'Verifying quote', 'Issuing digital gift card'],
              minDurationMs: 1600,
              execute: async () => {
                const response = await userService.purchaseGiftCard(
                  payload.product.product_id,
                  {
                    country_code: payload.country.code,
                    product_id: payload.product.product_id,
                    mode: payload.mode,
                    sender_name: payload.senderName,
                    sender_email: payload.senderEmail,
                    recipient_name: payload.mode === 'Buy for Myself' ? payload.senderName : payload.recipientName,
                    recipient_email: payload.mode === 'Buy for Myself' ? payload.senderEmail : payload.recipientEmail,
                    occasion: payload.occasion,
                    note: payload.message,
                    amount: payload.amount,
                    quantity: payload.quantity,
                    currency: payload.currency,
                    pin: pin.trim(),
                  },
                  idempotencyKeyRef.current,
                );

                const newBalance = Number(response?.new_balance);
                if (!Number.isNaN(newBalance) && session?.user) {
                  await updateSession({
                    user: {
                      ...session.user,
                      balance: newBalance,
                    },
                  });
                }

                queryClient.invalidateQueries({ queryKey: ['gift-card-create'] }).catch(() => undefined);
                queryClient.invalidateQueries({ queryKey: ['gift-card-history'] }).catch(() => undefined);

                return {
                  nextScreen: 'GiftSuccessScreen',
                  nextParams: {
                    gift_card: response?.gift_card ?? {},
                    transaction: response?.transaction ?? {},
                    preview: response?.preview ?? preview,
                  },
                };
              },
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
    heroCard: { borderRadius: 22, padding: spacing.l, marginBottom: spacing.m },
    heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    heroBrand: { fontFamily: fonts.bold, fontSize: 18, color: colors.white },
    heroIcon: {
      width: 36,
      height: 36,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.35)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroAmount: { marginTop: spacing.m, fontFamily: fonts.bold, fontSize: 28, color: colors.white },
    heroSub: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.88)' },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
      gap: spacing.s,
    },
    summaryLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.body, flex: 1 },
    summaryValue: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, flex: 1, textAlign: 'right' },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: spacing.s },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger, marginTop: spacing.s },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    infoText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    pinInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      fontFamily: fonts.regular,
      color: colors.text,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
  });

