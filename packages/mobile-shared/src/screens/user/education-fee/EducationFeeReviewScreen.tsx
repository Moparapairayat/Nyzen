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

type Institution = {
  id?: string;
  code?: string;
  name: string;
  location?: string;
  account_label?: string;
};

type RouteParams = {
  institution?: Institution;
  feeType?: string;
  amount?: number;
  studentId?: string;
  studentName?: string;
  program?: string;
  academicSession?: string;
};

export function EducationFeeReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const params = (route.params ?? {}) as RouteParams;
  const institution = params.institution ?? { name: 'Institution', location: 'Bangladesh' };
  const [pin, setPin] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const educationIdempotencyKeyRef = useRef(`education-fee-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: [
      'education-fee-preview',
      institution.id,
      params.feeType,
      params.studentId,
      params.studentName,
      params.program,
      params.academicSession,
      params.amount,
      activeCurrency,
    ],
    queryFn: () =>
      userService.getEducationFeePreview({
        institution_id: institution.id,
        institution_name: institution.name,
        fee_type: params.feeType ?? 'Tuition',
        student_id: params.studentId ?? '',
        student_name: params.studentName,
        program: params.program,
        academic_session: params.academicSession,
        amount: Number(params.amount ?? 0),
        currency: activeCurrency,
      }),
    enabled: Boolean(institution.name) && Boolean(params.feeType) && Boolean(params.studentId) && Number(params.amount ?? 0) > 0,
    staleTime: 20_000,
    retry: false,
  });

  const preview = previewQuery.data?.quote ?? {};
  const student = previewQuery.data?.student ?? {};
  const sourceCurrency = String(preview.source_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const payoutCurrency = String(preview.payout_currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceAmount = Number(preview.source_amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? 0);
  const reviewError = previewQuery.isError ? extractApiErrorMessage(previewQuery.error, 'Failed to prepare your education fee preview.') : null;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Education Fee" subtitle="Review and submit" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card>
          <Text style={styles.sectionTitle}>Institution</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Name</Text>
            <Text style={styles.value}>{institution.name}</Text>
          </View>
          {institution.location ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Location</Text>
              <Text style={styles.value}>{institution.location}</Text>
            </View>
          ) : null}
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Fee Type</Text>
            <Text style={styles.value}>{params.feeType ?? 'Tuition'}</Text>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Student Profile</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>{institution.account_label ?? 'Student ID'}</Text>
            <Text style={styles.value}>{params.studentId}</Text>
          </View>
          {student.student_name || params.studentName ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Student Name</Text>
              <Text style={styles.value}>{student.student_name ?? params.studentName}</Text>
            </View>
          ) : null}
          {student.program || params.program ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Program</Text>
              <Text style={styles.value}>{student.program ?? params.program}</Text>
            </View>
          ) : null}
          {student.academic_session || params.academicSession ? (
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Academic Session</Text>
              <Text style={styles.value}>{student.academic_session ?? params.academicSession}</Text>
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Payment Quote</Text>
          {previewQuery.isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.helperText}>Calculating live education fee preview...</Text>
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
                <Text style={styles.value}>{String(preview.settlement_eta ?? 'Processing within 2 hours')}</Text>
              </View>
              {preview.fx_label ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>FX Breakdown</Text>
                  <Text style={styles.infoValue}>{String(preview.fx_label)}</Text>
                </View>
              ) : null}
              <View style={styles.processingCard}>
                <Text style={styles.processingTitle}>Manual Processing Workflow</Text>
                <Text style={styles.processingText}>
                  Your education fee request will be validated first, then submitted to the institution finance desk for processing.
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
          label={isSubmitting ? 'Submitting...' : 'Submit Education Fee'}
          disabled={isSubmitting || previewQuery.isLoading || Boolean(reviewError)}
          onPress={async () => {
            if (!pin.trim()) {
              setSubmitError('Enter your transaction PIN.');
              return;
            }

            setSubmitError(null);
            setIsSubmitting(true);
            setIsSubmitting(false);
            launchTransactionProcessing(navigation, {
              title: 'Submitting Education Fee',
              subtitle: 'NyZen is validating the student record and securing this institution payment.',
              accent: colors.primary,
              steps: ['Securing request', 'Validating student', 'Submitting to institution'],
              minDurationMs: 1800,
              execute: async () => {
                const response = await userService.createEducationFee(
                  {
                    institution_id: institution.id,
                    institution_name: institution.name,
                    fee_type: params.feeType ?? 'Tuition',
                    student_id: params.studentId ?? '',
                    student_name: params.studentName,
                    program: params.program,
                    academic_session: params.academicSession,
                    amount: Number(params.amount ?? 0),
                    pin: pin.trim(),
                    currency: activeCurrency,
                  },
                  educationIdempotencyKeyRef.current,
                );

                const educationFee = response?.education_fee ?? {};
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
                  nextScreen: 'EducationFeeSuccessScreen',
                  nextParams: {
                    institutionName: institution.name,
                    feeType: params.feeType,
                    studentId: params.studentId,
                    studentName: params.studentName,
                    program: params.program,
                    academicSession: params.academicSession,
                    amount: educationFee.amount ?? payoutAmount,
                    payoutCurrency,
                    walletDebitAmount: educationFee.wallet_debit_amount ?? totalDebit,
                    walletDebitCurrency: educationFee.wallet_debit_currency ?? sourceCurrency,
                    charge: educationFee.charge ?? sourceFee,
                    status: educationFee.status ?? 'PROCESSING',
                    statusText: educationFee.status_text ?? 'Processing',
                    created_at: educationFee.created_at ?? transaction.created_at ?? new Date().toISOString(),
                    reference: transaction.reference ?? transaction.trx ?? educationFee.education_fee_id,
                    timeline: educationFee.timeline ?? transaction.timeline ?? [],
                    new_balance: newBalance,
                    settlementEta: preview.settlement_eta,
                    fxLabel: preview.fx_label,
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
    rowBetween: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
    },
    label: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.body },
    value: { flexShrink: 1, textAlign: 'right', fontFamily: fonts.bold, fontSize: 13, color: colors.text },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    helperText: { fontFamily: fonts.regular, fontSize: 12, color: colors.body },
    errorText: { fontFamily: fonts.bold, fontSize: 12, color: colors.danger },
    infoCard: { marginTop: spacing.m, padding: spacing.m, borderRadius: 16, backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft },
    infoLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, marginBottom: spacing.xs },
    infoValue: { fontFamily: fonts.regular, fontSize: 12, color: colors.body, lineHeight: 18 },
    processingCard: {
      marginTop: spacing.m,
      padding: spacing.m,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    processingTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.text, marginBottom: spacing.xs },
    processingText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: colors.body },
  });
