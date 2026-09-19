import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { useQueryClient } from '@tanstack/react-query';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Corridor = {
  id: string;
  country: string;
  currency: string;
  rate?: string;
  eta?: string;
};

type DeliveryMethod = {
  code: string;
  label: string;
  description?: string;
};

export function RemittanceReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const queryClient = useQueryClient();
  const styles = createStyles(colors, isDark);
  const corridor: Corridor = route.params?.corridor ?? { id: 'rm-1', country: 'Bangladesh', currency: 'BDT' };
  const deliveryMethod: DeliveryMethod = route.params?.deliveryMethod ?? { code: 'BANK_DEPOSIT', label: 'Bank Deposit' };
  const recipient = route.params?.recipient ?? {};
  const purpose: string = String(route.params?.purpose ?? 'Family Support');
  const note: string = String(route.params?.note ?? '');
  const preview = route.params?.preview ?? {};
  const quote = preview?.quote ?? {};
  const selectedBeneficiary = route.params?.selectedBeneficiary ?? null;
  const saveBeneficiary = Boolean(route.params?.saveBeneficiary);
  const beneficiaryNickname = String(route.params?.beneficiaryNickname ?? '').trim();
  const markFavorite = Boolean(route.params?.markFavorite);
  const source = preview?.source ?? {};
  const sourceCurrency = String(route.params?.sourceCurrency ?? quote?.source_currency ?? getActiveCurrency()).trim().toUpperCase() || getActiveCurrency();
  const payoutCurrency = String(quote?.payout_currency ?? corridor.currency ?? sourceCurrency).trim().toUpperCase() || sourceCurrency;
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [quoteClock, setQuoteClock] = useState(Date.now());
  const idempotencyKeyRef = useRef(`remittance-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const quoteExpiresAt = quote?.expires_at ? new Date(String(quote.expires_at)).getTime() : null;
  const quoteSecondsRemaining = quoteExpiresAt ? Math.max(0, Math.floor((quoteExpiresAt - quoteClock) / 1000)) : null;
  const quoteExpired = quoteSecondsRemaining !== null && quoteSecondsRemaining <= 0;

  React.useEffect(() => {
    if (!quoteExpiresAt) return;
    setQuoteClock(Date.now());
    const timer = setInterval(() => setQuoteClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quoteExpiresAt]);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Remittance" subtitle="Step 3 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Recipient</Text>
          <View style={styles.row}>
            <View style={styles.iconBubble}>
              <AppIcon ionicon="person-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{String(recipient.recipient_name ?? 'Recipient')}</Text>
              {recipient.recipient_phone ? <Text style={styles.rowSubtitle}>{String(recipient.recipient_phone)}</Text> : null}
              {recipient.masked_payout_account || recipient.payout_account ? (
                <Text style={styles.rowSubtitle}>{String(recipient.masked_payout_account ?? recipient.payout_account)}</Text>
              ) : null}
              {recipient.payout_provider ? <Text style={styles.rowSubtitle}>{String(recipient.payout_provider)}</Text> : null}
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Corridor</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Destination</Text>
            <Text style={styles.summaryValue}>{corridor.country}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Delivery</Text>
            <Text style={styles.summaryValue}>{deliveryMethod.label}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Purpose</Text>
            <Text style={styles.summaryValue}>{purpose}</Text>
          </View>
          {note ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Note</Text>
              <Text style={styles.summaryValue}>{note}</Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recipient Gets</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.recipient_gets ?? quote?.payout_amount ?? 0, payoutCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet Debit</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.total_debit ?? 0, sourceCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.source_fee ?? 0, sourceCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Balance After Transfer</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(source?.wallet?.post_transfer_balance ?? 0, sourceCurrency as any)}</Text>
          </View>
          {quote?.fx_label ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{String(quote.fx_label)}</Text>
            </View>
          ) : null}
          {quote?.fee_note ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="information-circle-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{String(quote.fee_note)}</Text>
            </View>
          ) : null}
          <View style={styles.noteRow}>
            <AppIcon ionicon="time-outline" size={16} color={colors.body} />
            <Text style={styles.noteText}>{String(quote?.settlement_eta ?? corridor.eta ?? 'Processing within 2 hours')}</Text>
          </View>
          {quoteExpiresAt ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon={quoteExpired ? 'alert-circle-outline' : 'timer-outline'} size={16} color={quoteExpired ? colors.danger : colors.body} />
              <Text style={[styles.noteText, quoteExpired && { color: colors.danger }]}>
                {quoteExpired ? 'Quote expired. Go back and refresh before submitting.' : `Quote locked for ${Math.floor((quoteSecondsRemaining ?? 0) / 60)}:${String((quoteSecondsRemaining ?? 0) % 60).padStart(2, '0')}`}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorization</Text>
          <TextInput
            style={styles.pinInput}
            placeholder="Enter your PIN"
            placeholderTextColor={colors.muted}
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          <Text style={styles.helperText}>NyZen will secure this payout request, run compliance review, and update the delivery timeline after submission.</Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Submitting...' : 'Submit Remittance'}
          disabled={isSubmitting || !quote?.total_debit || quoteExpired}
          onPress={async () => {
            if (quoteExpired) {
              setSubmitError('This quote expired. Go back and refresh the remittance quote.');
              return;
            }
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Remittance',
              subtitle: 'NyZen is securing the payout request and moving it into compliance review.',
              accent: colors.primary,
              steps: ['Securing request', 'Running compliance review', 'Queueing payout partner'],
              minDurationMs: 1800,
              execute: async () => {
                const response = await userService.createRemittance(
                  {
                    corridor_id: corridor.id,
                    delivery_method: deliveryMethod.code,
                    recipient_name: recipient.recipient_name,
                    recipient_phone: recipient.recipient_phone || undefined,
                    recipient_address: recipient.recipient_address || undefined,
                    payout_account: recipient.payout_account,
                    payout_provider: recipient.payout_provider || undefined,
                    amount: Number(quote?.recipient_gets ?? quote?.payout_amount ?? 0),
                    currency: sourceCurrency,
                    purpose,
                    note: note || undefined,
                    quote_id: quote?.quote_id,
                    beneficiary_id: selectedBeneficiary?.id,
                    save_beneficiary: selectedBeneficiary ? true : saveBeneficiary,
                    beneficiary_nickname: beneficiaryNickname || undefined,
                    is_favorite: markFavorite,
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

                queryClient.invalidateQueries({ queryKey: ['remittance-catalog'] }).catch(() => undefined);
                queryClient.invalidateQueries({ queryKey: ['remittance-history'] }).catch(() => undefined);

                return {
                  nextScreen: 'RemittanceSuccessScreen',
                  nextParams: {
                    remittance: response?.remittance ?? {},
                    transaction: response?.transaction ?? {},
                    preview: response?.preview ?? quote,
                    recipient,
                    corridor,
                    deliveryMethod,
                    purpose,
                    note,
                    currency: sourceCurrency,
                    new_balance: response?.new_balance,
                    beneficiary: response?.beneficiary ?? selectedBeneficiary ?? null,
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
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    rowBody: {
      flex: 1,
    },
    iconBubble: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
      gap: spacing.s,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
      flex: 1,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
      flexShrink: 1,
      textAlign: 'right',
    },
    noteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginTop: spacing.s,
    },
    noteText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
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
    helperText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
      lineHeight: 18,
    },
  });
