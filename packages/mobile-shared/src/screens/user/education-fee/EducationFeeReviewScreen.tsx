import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  ActionButton,
  DetailCard,
  HeroAmount,
  PinSheet,
  PromoCodeField,
  ProviderMark,
  ServiceNote,
  ServicePage,
  fonts,
  spacing,
} from '../../../components/ui';
import { checkPromoCode, type AppliedPromo } from '../../../services/promoCodes';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type Institution = {
  id?: string;
  name: string;
  location?: string;
  color?: string;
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

/** Education fees, step 3: what leaves the wallet and when the institution gets it, then the PIN. */
export function EducationFeeReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const activeCurrency = getActiveCurrency();
  const params = (route.params ?? {}) as RouteParams;
  const institution = params.institution ?? { name: 'Institution' };
  const feeType = params.feeType ?? 'Tuition';
  const [pinOpen, setPinOpen] = useState(false);
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const idempotencyKey = useRef(`education-fee-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const previewQuery = useQuery({
    queryKey: [
      'education-fee-preview',
      institution.id,
      feeType,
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
        fee_type: feeType,
        student_id: params.studentId ?? '',
        student_name: params.studentName,
        program: params.program,
        academic_session: params.academicSession,
        amount: Number(params.amount ?? 0),
        currency: activeCurrency,
      }),
    enabled: Boolean(institution.name && params.studentId) && Number(params.amount ?? 0) > 0,
    staleTime: 20_000,
    retry: false,
  });

  const preview = previewQuery.data?.quote ?? {};
  const student = previewQuery.data?.student ?? {};
  const sourceCurrency =
    String(preview.source_currency ?? activeCurrency)
      .trim()
      .toUpperCase() || activeCurrency;
  const payoutCurrency =
    String(preview.payout_currency ?? 'BDT')
      .trim()
      .toUpperCase() || 'BDT';
  const payoutAmount = Number(preview.payout_amount ?? params.amount ?? 0);
  const sourceFee = Number(preview.source_fee ?? 0);
  const totalDebit = Number(preview.total_debit ?? 0);
  const availableBalance = Number(preview.available_balance ?? 0);
  const settlementEta = String(preview.settlement_eta ?? 'Usually with the institution within a few hours');
  const reviewError = previewQuery.isError
    ? extractApiErrorMessage(previewQuery.error, 'We couldn’t work out this payment. Please try again.')
    : null;
  const ready = !previewQuery.isLoading && !reviewError && totalDebit > 0;
  const shortOf = ready && availableBalance + 0.00001 < totalDebit;

  const studentName = String(student.student_name ?? params.studentName ?? '').trim();
  const program = String(student.program ?? params.program ?? '').trim();
  const academicSession = String(student.academic_session ?? params.academicSession ?? '').trim();
  const studentRows = [
    { label: institution.account_label ?? 'Student ID', value: params.studentId ?? '' },
    ...(studentName ? [{ label: 'Student', value: studentName }] : []),
    ...(program ? [{ label: 'Program', value: program }] : []),
    ...(academicSession ? [{ label: 'Session', value: academicSession }] : []),
    { label: 'Fee for', value: feeType },
  ];
  const moneyRows = [
    { label: 'Fee amount', value: formatCurrencyAmount(payoutAmount, payoutCurrency as any) },
    { label: 'Service fee', value: formatCurrencyAmount(sourceFee, sourceCurrency as any), free: sourceFee <= 0 },
    ...(sourceCurrency !== payoutCurrency && preview.fx_label
      ? [{ label: 'Exchange rate', value: String(preview.fx_label), muted: true }]
      : []),
  ];

  const pay = (pin: string) => {
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: 'Paying the fee',
      subtitle: `Sending ${formatCurrencyAmount(payoutAmount, payoutCurrency as any)} to ${institution.name}.`,
      accent: colors.primary,
      icon: 'education',
      summary: { amount: formatCurrencyAmount(payoutAmount, payoutCurrency as any), name: institution.name },
      steps: ['Securing the payment', 'Checking the student', 'Sending to the institution'],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.createEducationFee(
          {
            institution_id: institution.id,
            institution_name: institution.name,
            fee_type: feeType,
            student_id: params.studentId ?? '',
            student_name: params.studentName,
            program: params.program,
            academic_session: params.academicSession,
            amount: Number(params.amount ?? 0),
            pin,
            currency: activeCurrency,
          },
          idempotencyKey.current,
        );
        const educationFee = response?.education_fee ?? {};
        const transaction = response?.transaction ?? {};
        const newBalance = response?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        return {
          nextScreen: 'EducationFeeSuccessScreen',
          nextParams: {
            institutionName: institution.name,
            institutionColor: institution.color,
            feeType,
            studentId: params.studentId,
            studentName: studentName || undefined,
            program: program || undefined,
            academicSession: academicSession || undefined,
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
            settlementEta,
          },
        };
      },
    });
  };

  return (
    <ServicePage
      title="Review"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <ActionButton
          label={ready ? `Pay ${formatCurrencyAmount(totalDebit, sourceCurrency as any)}` : 'Pay'}
          onPress={() => setPinOpen(true)}
          disabled={!ready || shortOf}
          secure
        />
      }
    >
      <HeroAmount
        mark={<ProviderMark name={institution.name} color={institution.color || undefined} size={56} />}
        label="You're paying"
        amount={formatCurrencyAmount(payoutAmount, payoutCurrency as any)}
        sub={`to ${institution.name}`}
      />

      <DetailCard rows={studentRows} />

      {previewQuery.isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Working out the cost…</Text>
        </View>
      ) : reviewError ? (
        <>
          <ServiceNote tone="danger" style={styles.gap}>
            {reviewError}
          </ServiceNote>
          <Pressable style={styles.link} onPress={() => void previewQuery.refetch()} accessibilityRole="button">
            <Text style={styles.linkText}>Try again</Text>
          </Pressable>
        </>
      ) : (
        <DetailCard
          style={styles.gap}
          rows={moneyRows}
          total={{ label: 'You pay', value: formatCurrencyAmount(totalDebit, sourceCurrency as any) }}
        />
      )}

      {shortOf ? (
        <>
          <ServiceNote tone="danger" style={styles.gap}>
            Your {sourceCurrency} balance is {formatCurrencyAmount(availableBalance, sourceCurrency as any)}. Add money
            to pay this fee.
          </ServiceNote>
          <Pressable
            style={styles.link}
            onPress={() => navigation.navigate('AddMoneyScreen', { currency: sourceCurrency })}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>Add money</Text>
          </Pressable>
        </>
      ) : ready ? (
        <ServiceNote icon="clock" style={styles.gap}>
          {settlementEta}. We'll let you know when {institution.name} confirms it.
        </ServiceNote>
      ) : null}

      <View style={styles.gap}>
        <PromoCodeField
          value={promo}
          currency={sourceCurrency as any}
          disabled={!ready}
          onChange={setPromo}
          onApply={(code) => checkPromoCode('education_fee', code, { amount: totalDebit })}
        />
      </View>

      <PinSheet
        visible={pinOpen}
        title="Confirm fee payment"
        summary={`${formatCurrencyAmount(payoutAmount, payoutCurrency as any)} → ${institution.name}`}
        icon="education"
        onClose={() => setPinOpen(false)}
        onSubmit={pay}
      />
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    gap: {
      marginTop: spacing.m,
    },
    loading: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      paddingVertical: spacing.l,
    },
    loadingText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    link: {
      alignSelf: 'center',
      marginTop: spacing.s,
      paddingVertical: spacing.xs,
    },
    linkText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
