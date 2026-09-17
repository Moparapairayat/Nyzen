import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Provider = {
  id?: string;
  code?: string;
  name: string;
  location?: string;
  account_label?: string;
};

type RouteParams = {
  provider?: Provider;
  paymentType?: string;
  memberId?: string;
  memberName?: string;
  mobileNumber?: string;
  nationalId?: string;
  branchName?: string;
  amount?: number;
};

export function MicroFinanceReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const params = (route.params ?? {}) as RouteParams;
  const provider = params.provider ?? { name: 'Microfinance Institution', location: 'Bangladesh' };
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(`microfinance-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: ['microfinance-preview', provider.id, params.paymentType, params.memberId, params.mobileNumber, params.amount, activeCurrency],
    queryFn: () =>
      userService.getMicrofinancePreview({
        provider_id: provider.id,
        provider_name: provider.name,
        payment_type: params.paymentType ?? 'Loan Installment',
        member_id: params.memberId ?? '',
        member_name: params.memberName ?? '',
        mobile_number: params.mobileNumber ?? '',
        national_id: params.nationalId,
        branch_name: params.branchName,
        amount: Number(params.amount ?? 0),
        currency: activeCurrency,
      }),
    enabled: Boolean(provider.name) && Boolean(params.paymentType) && Boolean(params.memberId) && Boolean(params.memberName) && Boolean(params.mobileNumber) && Number(params.amount ?? 0) > 0,
    staleTime: 20_000,
    retry: false,
  });

  const preview = previewQuery.data?.quote ?? {};
  const member = previewQuery.data?.member ?? {};
  const sourceCurrency = String(preview.source_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const payoutCurrency = String(preview.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceAmount = Number(preview.source_amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? 0);
  const reviewError = previewQuery.isError ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your microfinance payment preview.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Microfinance" subtitle="Review and submit" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Institution</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Name</Text>
            <Text style={styles.value}>{provider.name}</Text>
          </View>
          {provider.location ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Location</Text>
              <Text style={styles.value}>{provider.location}</Text>
            </View>
          ) : null}
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Payment Type</Text>
            <Text style={styles.value}>{params.paymentType ?? 'Loan Installment'}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Member Profile</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>{provider.account_label ?? 'Member ID'}</Text>
            <Text style={styles.value}>{params.memberId}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Member Name</Text>
            <Text style={styles.value}>{member.member_name ?? params.memberName}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Registered Mobile</Text>
            <Text style={styles.value}>{member.mobile_number ?? params.mobileNumber}</Text>
          </View>
          {member.branch_name || params.branchName ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Branch</Text>
              <Text style={styles.value}>{member.branch_name ?? params.branchName}</Text>
            </View>
          ) : null}
          {params.nationalId ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>National ID</Text>
              <Text style={styles.value}>{String(params.nationalId)}</Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payment Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Preparing live microfinance quote...</Text>
            </View>
          ) : null}
          {reviewError ? <Text style={styles.errorText}>{reviewError}</Text> : null}
          {!previewQuery.isLoading && !reviewError ? (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Institution Receives</Text>
                <Text style={styles.value}>{formatCurrencyAmount(payoutAmount, payoutCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Wallet Debit</Text>
                <Text style={styles.value}>{formatCurrencyAmount(sourceAmount, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Service Fee</Text>
                <Text style={styles.value}>{formatCurrencyAmount(sourceFee, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Total Debit</Text>
                <Text style={styles.value}>{formatCurrencyAmount(totalDebit, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Available Balance</Text>
                <Text style={styles.value}>{formatCurrencyAmount(availableBalance, sourceCurrency as any)}</Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Settlement ETA</Text>
                <Text style={styles.value}>{String(preview.settlement_eta ?? 'Processing within 45 minutes')}</Text>
              </View>
              {preview.fx_label ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>FX Breakdown</Text>
                  <Text style={styles.infoValue}>{String(preview.fx_label)}</Text>
                </View>
              ) : null}
              <View style={styles.processingCard}>
                <Text style={styles.processingTitle}>Manual Branch Workflow</Text>
                <Text style={styles.processingText}>
                  NyZen validates the member reference first. After that, the selected institution processes the request through branch operations and confirms settlement.
                </Text>
              </View>
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Authorize with PIN</Text>
          <Input
            label="Transaction PIN"
            placeholder="Enter your PIN"
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
            errorText={submitError ?? undefined}
          />
        </Card>

        <Button
          label="Submit Microfinance Payment"
          disabled={previewQuery.isLoading || Boolean(reviewError)}
          onPress={() => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Microfinance Payment',
              subtitle: 'NyZen is validating the member profile and securing this microfinance payment request.',
              accent: colors.primary,
              steps: ['Securing request', 'Validating member', 'Submitting to branch operations'],
              minDurationMs: 1800,
              execute: async () => {
                const response = await userService.createMicrofinance(
                  {
                    provider_id: provider.id,
                    provider_name: provider.name,
                    payment_type: params.paymentType ?? 'Loan Installment',
                    member_id: params.memberId ?? '',
                    member_name: params.memberName ?? '',
                    mobile_number: params.mobileNumber ?? '',
                    national_id: params.nationalId,
                    branch_name: params.branchName,
                    amount: Number(params.amount ?? 0),
                    pin: pin.trim(),
                    currency: activeCurrency,
                    note: `Microfinance payment to ${provider.name}`,
                  },
                  idempotencyKeyRef.current,
                );

                const microFinance = response?.micro_finance ?? {};
                const transaction = response?.transaction ?? {};
                const newBalance = response?.new_balance;
                if (typeof newBalance === 'number' && session?.user) {
                  await updateSession({
                    user: {
                      ...session.user,
                      balance: newBalance,
                    },
                  });
                }

                return {
                  nextScreen: 'MicroFinanceSuccessScreen',
                  nextParams: {
                    providerName: provider.name,
                    paymentType: params.paymentType,
                    memberId: params.memberId,
                    memberName: params.memberName,
                    mobileNumber: params.mobileNumber,
                    branchName: params.branchName,
                    amount: microFinance.amount ?? payoutAmount,
                    payoutCurrency,
                    walletDebitAmount: microFinance.wallet_debit_amount ?? totalDebit,
                    walletDebitCurrency: microFinance.wallet_debit_currency ?? sourceCurrency,
                    charge: microFinance.charge ?? sourceFee,
                    status: microFinance.status ?? 'PROCESSING',
                    statusText: microFinance.status_text ?? 'Processing',
                    created_at: microFinance.created_at ?? transaction.created_at ?? new Date().toISOString(),
                    reference: transaction.reference ?? transaction.trx ?? microFinance.micro_finance_id,
                    timeline: microFinance.timeline ?? transaction.timeline ?? [],
                    new_balance: newBalance,
                    settlementEta: preview.settlement_eta,
                    fxLabel: preview.fx_label,
                    microfinance: transaction,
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
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.s, marginBottom: spacing.s },
    label: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    value: { flex: 1, textAlign: 'right', fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
    infoCard: {
      marginTop: spacing.s,
      borderRadius: 14,
      padding: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    infoLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, marginBottom: spacing.xs },
    infoValue: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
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
  });
