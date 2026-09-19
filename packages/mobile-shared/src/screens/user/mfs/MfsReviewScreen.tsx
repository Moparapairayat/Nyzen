import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Provider = {
  id: string;
  code?: string;
  name: string;
  location?: string;
  color?: string;
  icon?: string;
  currency?: string;
  field_hint?: string;
};

type RouteParams = {
  provider?: Provider;
  serviceType?: string;
  walletType?: string;
  purpose?: string;
  accountNumber?: string;
  recipientName?: string;
  amount?: number;
  currency?: string;
};

export function MfsReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = (route.params ?? {}) as RouteParams;
  const provider = params.provider ?? { id: 'bkash', name: 'bKash', location: 'Bangladesh', color: colors.primary, icon: 'phone-portrait-outline' };
  const serviceType = 'Send';
  const walletType = 'Personal';
  const purpose = String(params.purpose ?? 'Personal').trim() || 'Personal';
  const accountNumber = String(params.accountNumber ?? '').trim();
  const recipientName = String(params.recipientName ?? '').trim();
  const activeCurrency = String(params.currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef(`mfs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: ['mfs-preview', provider.id, serviceType, walletType, accountNumber, purpose, params.amount, activeCurrency],
    queryFn: () =>
      userService.getMfsPreview({
        provider_id: provider.id,
        provider_name: provider.name,
        service_type: serviceType,
        wallet_type: walletType,
        account_number: accountNumber,
        recipient_name: recipientName || undefined,
        purpose,
        amount: Number(params.amount ?? 0),
        currency: activeCurrency,
      }),
    enabled: Boolean(provider.name) && Boolean(purpose) && Boolean(accountNumber) && Number(params.amount ?? 0) > 0,
    staleTime: 20_000,
    retry: false,
  });

  const preview = previewQuery.data?.quote ?? {};
  const recipient = previewQuery.data?.recipient ?? {};
  const sourceCurrency = String(preview.source_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const payoutCurrency = String(preview.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceAmount = Number(preview.source_amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? 0);
  const reviewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your MFS transfer preview.')
    : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="MFS" subtitle="Review and submit" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Transfer Channel</Text>
          <View style={styles.identityRow}>
            <View style={[styles.identityIcon, { borderColor: provider.color ?? colors.primary, backgroundColor: `${provider.color ?? colors.primary}1A` }]}>
              <AppIcon ionicon={(provider.icon || 'phone-portrait-outline') as any} size={18} color={provider.color ?? colors.primary} />
            </View>
            <View style={styles.identityBody}>
              <Text style={styles.identityTitle}>{provider.name}</Text>
              <Text style={styles.identitySubtitle}>Personal wallet transfer</Text>
              {provider.location ? <Text style={styles.identityMeta}>{provider.location}</Text> : null}
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recipient Wallet</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet Number</Text>
            <Text style={styles.summaryValue}>{String(recipient.masked_account_number ?? accountNumber)}</Text>
          </View>
          {recipient.recipient_name || recipientName ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Recipient Name</Text>
              <Text style={styles.summaryValue}>{String(recipient.recipient_name ?? recipientName)}</Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Purpose</Text>
            <Text style={styles.summaryValue}>{purpose}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Preparing live MFS quote...</Text>
            </View>
          ) : null}
          {reviewError ? <Text style={styles.errorText}>{reviewError}</Text> : null}
          {!previewQuery.isLoading && !reviewError ? (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Recipient Gets</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(payoutAmount, payoutCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Wallet Debit</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(sourceAmount, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Service Fee</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(sourceFee, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total Debit</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(totalDebit, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Available Balance</Text>
                <Text style={styles.summaryValue}>{formatCurrencyAmount(availableBalance, sourceCurrency as any)}</Text>
              </View>
              {preview.post_transfer_balance !== undefined ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Balance After Transfer</Text>
                  <Text style={styles.summaryValue}>{formatCurrencyAmount(Number(preview.post_transfer_balance ?? 0), sourceCurrency as any)}</Text>
                </View>
              ) : null}
              {preview.fx_label ? (
                <View style={styles.noteRow}>
                  <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.body} />
                  <Text style={styles.noteText}>{String(preview.fx_label)}</Text>
                </View>
              ) : null}
              <View style={styles.noteRow}>
                <AppIcon ionicon="time-outline" size={16} color={colors.body} />
                <Text style={styles.noteText}>{String(preview.settlement_eta ?? 'Processing within 10 minutes')}</Text>
              </View>
              <View style={styles.processingCard}>
                <Text style={styles.processingTitle}>Manual Wallet Workflow</Text>
                <Text style={styles.processingText}>
                  NyZen validates the recipient wallet first. After that, the selected MFS channel processes the transfer and updates the final settlement status.
                </Text>
              </View>
            </>
          ) : null}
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
          <Text style={styles.helperText}>This transfer will be submitted for secure wallet validation and manual channel processing.</Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Submitting...' : 'Submit MFS Transfer'}
          disabled={isSubmitting || previewQuery.isLoading || Boolean(reviewError)}
          onPress={() => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting MFS Transfer',
              subtitle: 'NyZen is validating the recipient wallet and securing this mobile financial transfer.',
              accent: colors.primary,
              steps: ['Securing request', 'Validating wallet', 'Submitting transfer'],
              minDurationMs: 1800,
              execute: async () => {
                const response = await userService.createMfs(
                  {
                    provider_id: provider.id,
                    provider_name: provider.name,
                    service_type: serviceType,
                    wallet_type: walletType,
                    account_number: accountNumber,
                    recipient_name: recipientName || undefined,
                    purpose,
                    amount: Number(params.amount ?? 0),
                    currency: activeCurrency,
                    pin: pin.trim(),
                    note: `Personal wallet transfer via ${provider.name}`,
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

                queryClient.invalidateQueries({ queryKey: ['mfs-catalog'] }).catch(() => undefined);
                queryClient.invalidateQueries({ queryKey: ['mfs-history'] }).catch(() => undefined);

                return {
                  nextScreen: 'MfsSuccessScreen',
                  nextParams: {
                    mfs: response?.mfs ?? {},
                    transaction: response?.transaction ?? {},
                    preview: response?.preview ?? preview,
                    provider,
                    recipient: response?.transaction ?? recipient,
                    serviceType: 'Send',
                    walletType: 'Personal',
                    purpose,
                    accountNumber,
                    recipientName,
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
    sectionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text, marginBottom: spacing.s },
    identityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    identityIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    identityBody: { flex: 1 },
    identityTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.text },
    identitySubtitle: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    identityMeta: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 11, color: colors.muted },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    summaryValue: { flex: 1, textAlign: 'right', fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger, lineHeight: 18 },
    noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    processingCard: {
      marginTop: spacing.m,
      borderRadius: 16,
      padding: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(245,158,11,0.24)' : 'rgba(245,158,11,0.18)',
      backgroundColor: isDark ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)',
    },
    processingTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: spacing.xs },
    processingText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
    pinInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.border,
      borderRadius: 12,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      fontFamily: fonts.regular,
      color: colors.text,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
  });
