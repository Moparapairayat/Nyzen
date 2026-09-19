import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Campaign = {
  id: string;
  name: string;
  focus?: string;
  currency?: string;
  color?: string;
  impact_copy?: string | null;
};

export function DonationReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as Record<string, any>;
  const campaign = (params.campaign ?? {}) as Campaign;
  const cause = String(params.cause ?? '').trim();
  const donorName = String(params.donorName ?? '').trim();
  const donorEmail = String(params.donorEmail ?? '').trim();
  const amount = Number(params.amount ?? 0);
  const activeCurrency = String(params.currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(`donation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: ['donation-preview', campaign.id, cause, donorName, donorEmail, amount, activeCurrency],
    queryFn: () =>
      userService.getDonationPreview({
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        cause,
        donor_name: donorName,
        donor_email: donorEmail,
        amount,
        currency: activeCurrency,
      }),
    enabled: Boolean(campaign.id) && Boolean(cause) && Boolean(donorName) && Boolean(donorEmail) && amount > 0,
    staleTime: 20_000,
    retry: false,
  });

  const quote = previewQuery.data?.quote ?? {};
  const previewCampaign = previewQuery.data?.campaign ?? campaign;
  const sourceCurrency = String(quote.source_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const payoutCurrency = String(quote.payout_currency ?? previewCampaign.currency ?? 'USD').trim().toUpperCase() || 'USD';
  const previewError = previewQuery.isError ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your donation preview.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Donation" subtitle="Review" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Campaign</Text>
          <View style={styles.identityRow}>
            <View style={[styles.identityIcon, { backgroundColor: `${previewCampaign.color ?? colors.primary}1A`, borderColor: previewCampaign.color ?? colors.primary }]}>
              <AppIcon ionicon="heart-outline" size={18} color={previewCampaign.color ?? colors.primary} />
            </View>
            <View style={styles.identityBody}>
              <Text style={styles.identityTitle}>{previewCampaign.name || 'Campaign'}</Text>
              <Text style={styles.identitySubtitle}>{previewCampaign.focus || 'General Support'}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Donor</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Donor Name</Text>
            <Text style={styles.summaryValue}>{donorName}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Email</Text>
            <Text style={styles.summaryValue}>{donorEmail}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Cause</Text>
            <Text style={styles.summaryValue}>{cause}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Live Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Preparing live donation quote...</Text>
            </View>
          ) : null}
          {previewError ? <Text style={styles.errorText}>{previewError}</Text> : null}
          {!previewQuery.isLoading && !previewError ? (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(quote.total_debit ?? amount), sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Campaign Receives</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(quote.recipient_gets ?? 0), payoutCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Platform Fee</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(quote.source_fee ?? 0), sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Balance After Donation</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(quote.post_transfer_balance ?? 0), sourceCurrency as any)}</Text>
              </View>
              {quote.fx_label ? (
                <View style={styles.noteRow}>
                  <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.body} />
                  <Text style={styles.noteText}>{String(quote.fx_label)}</Text>
                </View>
              ) : null}
              {quote.impact_summary ? (
                <View style={styles.impactCard}>
                  <AppIcon ionicon="sparkles-outline" size={16} color={colors.primary} />
                  <Text style={styles.impactText}>{String(quote.impact_summary)}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Message (Optional)</Text>
          <TextInput
            style={styles.messageInput}
            placeholder="Add a short internal note for this donation"
            placeholderTextColor={colors.muted}
            value={note}
            onChangeText={setNote}
            multiline
          />
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorize with PIN</Text>
          <TextInput
            style={styles.pinInput}
            placeholder="Enter your PIN"
            placeholderTextColor={colors.muted}
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          <Text style={styles.helperText}>NyZen commits this donation instantly after successful authorization.</Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label="Confirm Donation"
          disabled={!pin.trim() || previewQuery.isLoading || Boolean(previewError)}
          onPress={() => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            launchTransactionProcessing(navigation, {
              title: 'Committing Donation',
              subtitle: 'NyZen is verifying this campaign and committing your donation securely.',
              accent: colors.primary,
              steps: ['Securing donation', 'Verifying campaign', 'Committing donation'],
              minDurationMs: 1600,
              execute: async () => {
                const response = await userService.createDonation(
                  {
                    campaign_id: campaign.id,
                    campaign_name: campaign.name,
                    cause,
                    donor_name: donorName,
                    donor_email: donorEmail,
                    amount,
                    currency: activeCurrency,
                    pin: pin.trim(),
                    note: note.trim() || undefined,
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

                queryClient.invalidateQueries({ queryKey: ['donation-catalog'] }).catch(() => undefined);
                queryClient.invalidateQueries({ queryKey: ['donation-history'] }).catch(() => undefined);

                return {
                  nextScreen: 'DonationSuccessScreen',
                  nextParams: {
                    donation: response?.donation ?? {},
                    transaction: response?.transaction ?? {},
                    preview: response?.preview ?? quote,
                    campaign: response?.campaign ?? previewCampaign,
                    donorName,
                    donorEmail,
                    cause,
                    currency: sourceCurrency,
                    payoutCurrency,
                    new_balance: response?.new_balance,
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
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, marginBottom: spacing.s },
    identityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    identityIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    identityBody: { flex: 1 },
    identityTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    identitySubtitle: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: 2 },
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
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, marginTop: spacing.s },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    impactCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    impactText: { flex: 1, fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: colors.text },
    messageInput: {
      minHeight: 88,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      fontFamily: fonts.regular,
      color: colors.text,
      textAlignVertical: 'top',
      backgroundColor: isDark ? colors.surface : colors.white,
    },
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
