import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Bank = {
  id?: string;
  name: string;
  code?: string;
  country?: string;
  countryCode?: string;
};

export function BankTransferReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const bank: Bank = route.params?.bank ?? { name: 'Bank' };
  const accountName: string = route.params?.accountName ?? '';
  const accountNumber: string = route.params?.accountNumber ?? '';
  const routingNumber: string = route.params?.routingNumber ?? '';
  const swiftCode: string = route.params?.swiftCode ?? '';
  const amount: string = route.params?.amount ?? '0';
  const sourceCurrency: string = route.params?.currency ?? getActiveCurrency();
  const payoutCurrency: string = route.params?.payoutCurrency ?? sourceCurrency;
  const transferType: string = route.params?.transferType ?? 'standard';
  const transferTypeLabel: string = route.params?.transferTypeLabel ?? 'Standard';
  const reference: string = route.params?.reference ?? '';
  const note: string = route.params?.note ?? '';
  const beneficiaryId = route.params?.beneficiaryId;
  const saveBeneficiary = Boolean(route.params?.saveBeneficiary ?? false);
  const beneficiaryNickname = route.params?.beneficiaryNickname;
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const bankTransferIdempotencyKeyRef = useRef(`bank-transfer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewParams = useMemo(() => ({
    beneficiary_id: beneficiaryId,
    bank_id: bank.id,
    bank_name: bank.name,
    bank_code: bank.code,
    country_code: bank.countryCode,
    account_number: accountNumber,
    account_name: accountName,
    routing_number: routingNumber || undefined,
    swift_code: swiftCode || undefined,
    amount,
    currency: sourceCurrency,
    payout_currency: payoutCurrency,
    transfer_type: transferType,
  }), [accountName, accountNumber, amount, bank.code, bank.countryCode, bank.id, bank.name, beneficiaryId, payoutCurrency, routingNumber, sourceCurrency, swiftCode, transferType]);

  const previewQuery = useQuery({
    queryKey: ['bank-transfer-preview', previewParams],
    queryFn: () => userService.getBankTransferPreview(previewParams),
    enabled: Boolean(accountName && accountNumber && amount && Number(amount) > 0),
    retry: false,
  });

  const quote = previewQuery.data?.quote ?? null;
  const source = previewQuery.data?.source ?? null;
  const beneficiary = previewQuery.data?.beneficiary ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Bank Transfer" subtitle="Step 3 of 3" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Source Wallet</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Wallet</Text>
            <Text style={styles.summaryValue}>{sourceCurrency} Wallet</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Available Balance</Text>
            <Text style={styles.summaryValue}>
              {formatCurrencyAmount(source?.wallet?.available_balance ?? 0, sourceCurrency as any)}
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Recipient</Text>
          <View style={styles.bankRow}>
            <View style={styles.bankIcon}>
              <AppIcon ionicon="business-outline" size={18} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.bankName}>{bank.name}</Text>
              <Text style={styles.bankCode}>{beneficiary?.masked_account_number ?? accountNumber}</Text>
            </View>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Account Name</Text>
            <Text style={styles.summaryValue}>{(beneficiary?.account_name ?? accountName) || '-'}</Text>
          </View>
          {routingNumber ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Routing / Sort</Text>
              <Text style={styles.summaryValue}>{routingNumber}</Text>
            </View>
          ) : null}
          {swiftCode ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>SWIFT</Text>
              <Text style={styles.summaryValue}>{swiftCode}</Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Transfer Speed</Text>
            <Text style={styles.summaryValue}>{previewQuery.data?.transfer_type?.label ?? transferTypeLabel}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Payout Currency</Text>
            <Text style={styles.summaryValue}>{payoutCurrency}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Transfer Summary</Text>
          {previewQuery.isLoading ? <Text style={styles.helperText}>Calculating live transfer quote...</Text> : null}
          {!previewQuery.isLoading && previewQuery.isError ? (
            <Text style={styles.errorText}>{extractApiErrorMessage(previewQuery.error, 'Unable to calculate transfer quote.')}</Text>
          ) : null}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Recipient Gets</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.recipient_gets ?? quote?.payout_amount ?? amount, payoutCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Payout Fee</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.payout_fee ?? 0, payoutCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>You Pay</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(quote?.total_debit ?? amount, sourceCurrency as any)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Balance After Transfer</Text>
            <Text style={styles.summaryValue}>{formatCurrencyAmount(source?.wallet?.post_transfer_balance ?? 0, sourceCurrency as any)}</Text>
          </View>
          <View style={styles.noteRow}>
            <AppIcon ionicon="time-outline" size={16} color={colors.body} />
            <Text style={styles.noteText}>{quote?.settlement_eta ?? 'Same day'} settlement expected.</Text>
          </View>
          {quote?.fx_label ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="swap-horizontal-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{quote.fx_label}</Text>
            </View>
          ) : null}
          {quote?.fee_note ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="information-circle-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{quote.fee_note}</Text>
            </View>
          ) : null}
          {reference ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="document-text-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{reference}</Text>
            </View>
          ) : null}
          {note ? (
            <View style={styles.noteRow}>
              <AppIcon ionicon="create-outline" size={16} color={colors.body} />
              <Text style={styles.noteText}>{note}</Text>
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
          <Text style={styles.helperText}>After PIN confirmation, this payout enters manual review before bank release.</Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <Button
          label={isSubmitting ? 'Submitting...' : 'Submit Transfer Request'}
          disabled={isSubmitting || previewQuery.isLoading || previewQuery.isError}
          onPress={async () => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Transfer',
              subtitle: 'NyZen is validating this beneficiary and queueing the transfer for processing.',
              accent: colors.primary,
              steps: ['Securing request', 'Validating beneficiary', 'Queueing for review'],
              minDurationMs: 1800,
              execute: async () => {
                const idempotencyKey = bankTransferIdempotencyKeyRef.current;
                const response = await userService.createBankTransfer(
                  {
                    beneficiary_id: beneficiaryId,
                    bank_id: bank.id,
                    bank_name: bank.name,
                    bank_code: bank.code,
                    country_code: bank.countryCode,
                    account_name: accountName.trim(),
                    account_number: accountNumber.trim(),
                    routing_number: routingNumber.trim() || undefined,
                    swift_code: swiftCode.trim() || undefined,
                    amount: Number(amount),
                    currency: sourceCurrency,
                    payout_currency: payoutCurrency,
                    transfer_type: transferType,
                    reference: reference.trim() || undefined,
                    note: note.trim() || undefined,
                    pin: pin.trim(),
                    save_beneficiary: saveBeneficiary,
                    beneficiary_nickname: beneficiaryNickname,
                  },
                  idempotencyKey,
                );
                const transfer = response?.transfer ?? {};
                const newBalance = response?.wallet?.new_balance;
                if (typeof newBalance === 'number' && session?.user) {
                  await updateSession({
                    user: {
                      ...session.user,
                      balance: newBalance,
                    },
                  });
                }
                return {
                  nextScreen: 'BankTransferSuccessScreen',
                  nextParams: {
                    transfer,
                    amount: transfer.amount ?? amount,
                    charge: transfer.fee ?? quote?.fee ?? 0,
                    total: transfer.total_amount ?? quote?.total_debit ?? amount,
                    trx: transfer.reference,
                    reference: transfer.reference,
                    status: transfer.status_text ?? transfer.status ?? 'Pending Review',
                    created_at: transfer.created_at ?? new Date().toISOString(),
                    note: transfer.note ?? note,
                    bank: transfer.bank_name ?? bank.name,
                    recipient: transfer.account_name ?? accountName,
                    account_number: transfer.masked_account_number ?? transfer.account_number ?? accountNumber,
                    new_balance: newBalance,
                    method: previewQuery.data?.transfer_type?.label ?? transferTypeLabel,
                    transactionType: 'Bank Transfer',
                    currency: sourceCurrency,
                    payoutCurrency,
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
    bankRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    bankIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bankName: { fontFamily: fonts.bold, color: colors.text },
    bankCode: { marginTop: spacing.xs, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    summaryLabel: { fontFamily: fonts.regular, color: colors.body },
    summaryValue: { fontFamily: fonts.bold, color: colors.text, flexShrink: 1, textAlign: 'right', marginLeft: spacing.s },
    noteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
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
    helperText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { marginTop: spacing.s, fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
  });


