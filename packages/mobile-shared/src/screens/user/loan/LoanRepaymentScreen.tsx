import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  ListItem,
  StatCard,
  TopBar,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { newIdempotencyKey } from '../../../services/ui/idempotency';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { useAuth } from '../../../auth/AuthProvider';
import { launchTransactionProcessing } from '../system/transactionProcessing';

type LoanOffer = {
  id?: string;
  amount: number;
  currency?: string;
  tenure_months?: number;
  tenure?: string;
  monthly_installment?: number;
  monthly?: number;
  service_fee?: number;
  fee?: number;
  interest_rate?: number;
  rate?: number;
  total_repayable?: number;
  wallet_credit_amount?: number;
  wallet_credit_currency?: string;
  next_due_at?: string;
  label?: string;
};

export function LoanRepaymentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const activeCurrency = getActiveCurrency();
  const readOnly = Boolean(route.params?.readOnly);
  const repaymentFlow = route.params?.mode === 'repay';
  const repaymentMode = route.params?.repaymentMode === 'full' ? 'full' : 'due';
  const loan = route.params?.loan ?? null;
  const repaymentPreview = route.params?.repaymentPreview ?? null;

  const [autoPay, setAutoPay] = useState(true);
  const [pin, setPin] = useState('');
  const idempotencyKeyRef = useRef(newIdempotencyKey('loan'));
  const [errorText, setErrorText] = useState<string | null>(null);

  const offer: LoanOffer = repaymentFlow
    ? {
        id: loan?.reference ?? loan?.id ?? 'loan',
        amount: Number(loan?.principal_bdt ?? 0),
        currency: String(loan?.principal_currency ?? 'BDT'),
        tenure_months: Number(loan?.tenure_months ?? 6),
        monthly_installment: Number(loan?.monthly_installment ?? 0),
        total_repayable: Number(loan?.total_repayable ?? 0),
        wallet_credit_amount: Number(loan?.wallet_credit_amount ?? 0),
        wallet_credit_currency: String(loan?.wallet_credit_currency ?? activeCurrency),
        service_fee: Number(loan?.service_fee_bdt ?? 0),
        interest_rate: Number(loan?.interest_rate ?? 0),
        next_due_at: String(loan?.next_due_at ?? ''),
        label: String(loan?.label ?? 'NyZen Loan'),
      }
    : route.params?.offer ?? {
        id: 'loan_instant_cash_6m',
        amount: 20000,
        currency: 'BDT',
        tenure_months: 6,
        monthly_installment: 3811.67,
        total_repayable: 22870,
        wallet_credit_amount: 163.54,
        wallet_credit_currency: activeCurrency,
        service_fee: 420,
        interest_rate: 2.1,
        label: 'Popular',
      };

  const months = useMemo(() => {
    const direct = Number(offer.tenure_months ?? 0);
    if (direct > 0) return direct;
    const raw = String(offer.tenure ?? '').split(' ')[0];
    const parsed = Number(raw);
    return parsed > 0 ? parsed : 6;
  }, [offer.tenure, offer.tenure_months]);

  const monthlyInstallment = Number(offer.monthly_installment ?? offer.monthly ?? 0);
  const serviceFee = Number(offer.service_fee ?? offer.fee ?? 0);
  const rate = Number(offer.interest_rate ?? offer.rate ?? 2.2);
  const principalCurrency = String(offer.currency ?? 'BDT').trim().toUpperCase() || 'BDT';
  const walletCreditAmount = Number(offer.wallet_credit_amount ?? 0);
  const walletCreditCurrency =
    String(offer.wallet_credit_currency ?? activeCurrency).trim().toUpperCase() || activeCurrency;
  const nextDue = offer.next_due_at
    ? new Date(offer.next_due_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : `${months} month plan`;

  const totalRepay = useMemo(
    () => Number(offer.total_repayable ?? (monthlyInstallment * months + serviceFee)),
    [months, monthlyInstallment, offer.total_repayable, serviceFee],
  );
  const statusText = repaymentFlow
    ? repaymentMode === 'full'
      ? 'Settlement'
      : 'Due Repayment'
    : 'Pre-approved';
  const primaryHeroValue = repaymentFlow
    ? formatCurrencyAmount(Number(repaymentPreview?.amount_bdt ?? 0), 'BDT' as any)
    : formatCurrencyAmount(Number(offer.amount ?? 0), principalCurrency as any);
  const secondaryHeroValue = repaymentFlow
    ? formatCurrencyAmount(
        Number(repaymentPreview?.source_amount ?? 0),
        String(repaymentPreview?.source_currency ?? activeCurrency).toUpperCase() as any,
      )
    : formatCurrencyAmount(walletCreditAmount, walletCreditCurrency as any);

  const schedule = Array.isArray(loan?.schedule) && loan.schedule.length
    ? loan.schedule.map((item: Record<string, any>) => ({
        title: `Installment ${item.installment ?? '-'}`,
        subtitle: item.due_at
          ? `Due ${new Date(item.due_at).toLocaleDateString()}`
          : 'Due date pending',
        right: formatCurrencyAmount(Number(item.total_due_bdt ?? 0), 'BDT' as any),
      }))
    : Array.from({ length: months }, (_, index) => ({
        title: `Installment ${index + 1}`,
        subtitle: `Due in ${index + 1} month(s)`,
        right: formatCurrencyAmount(monthlyInstallment, 'BDT' as any),
      }));

  const loanReference =
    String(loan?.reference ?? route.params?.reference ?? route.params?.transaction_id ?? '').trim() ||
    `LN-${Date.now().toString().slice(-6)}`;
  const canConfirm = readOnly || (pin.trim().length >= 4 && (repaymentFlow ? Number(repaymentPreview?.source_amount ?? 0) > 0 : Number(offer.amount) > 0));

  const handleConfirm = async () => {
    if (readOnly) {
      if (repaymentFlow && loanReference) {
        navigation.navigate('LoanDetailsScreen', {
          reference: loanReference,
          loan,
        });
        return;
      }
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }

    setErrorText(null);

    if (repaymentFlow) {
      launchTransactionProcessing(navigation, {
        title: 'Processing Repayment',
        subtitle: 'NyZen is collecting the repayment and updating your loan balance.',
        accent: colors.primary,
        steps: ['Checking wallet', 'Recording repayment', 'Refreshing loan status'],
        minDurationMs: 1800,
        execute: async () => {
          const response = await userService.repayLoan({
            loan_reference: loanReference,
            mode: repaymentMode,
            currency: String(repaymentPreview?.source_currency ?? activeCurrency).toUpperCase(),
            pin: pin.trim(),
          }, idempotencyKeyRef.current);

          const newBalance = Number(response?.wallet?.new_balance ?? NaN);
          if (!Number.isNaN(newBalance) && session?.user) {
            await updateSession({
              user: {
                ...session.user,
                balance: newBalance,
              },
            });
          }

          return {
            nextScreen: 'LoanSuccessScreen',
            nextParams: {
              flow: 'repayment',
              loan: response?.loan ?? loan,
              repayment: response?.repayment ?? {},
              repaymentPreview: response?.preview ?? repaymentPreview,
              transactionType: 'Loan Repayment',
              reference: response?.repayment?.reference ?? loanReference,
              amount: Number(response?.repayment?.amount ?? repaymentPreview?.source_amount ?? 0),
              walletCreditCurrency: String(response?.repayment?.currency ?? repaymentPreview?.source_currency ?? activeCurrency).toUpperCase(),
              principalBdt: Number(response?.preview?.amount_bdt ?? repaymentPreview?.amount_bdt ?? 0),
              principalCurrency: 'BDT',
              total: Number(response?.loan?.remaining_balance_bdt ?? loan?.remaining_balance_bdt ?? 0),
              monthly: Number(response?.loan?.monthly_installment ?? loan?.monthly_installment ?? 0),
              newBalance,
              nextDueAt: response?.loan?.next_due_at ?? loan?.next_due_at,
            },
          };
        },
      });
      return;
    }

    launchTransactionProcessing(navigation, {
      title: 'Approving Loan',
      subtitle: 'NyZen is validating your eligibility and crediting the approved amount to your wallet.',
      accent: colors.primary,
      steps: ['Checking eligibility', 'Approving offer', 'Crediting wallet'],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.applyLoan({
          offer_id: offer.id,
          amount: Number(offer.amount ?? 0),
          tenure_months: months,
          purpose: offer.label ?? 'General purpose',
          auto_pay: autoPay,
          pin: pin.trim(),
          currency: walletCreditCurrency,
          note: `NyZen loan (${offer.label ?? 'Loan'})`,
        }, idempotencyKeyRef.current);

        const loanTx = response?.loan ?? {};
        const newBalance = response?.wallet?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({
            user: {
              ...session.user,
              balance: newBalance,
            },
          });
        }

        const transactionId =
          String(loanTx.reference ?? loanTx.trx ?? loanTx.loan_id ?? '').trim() || loanReference;

        return {
          nextScreen: 'LoanSuccessScreen',
          nextParams: {
            loan: loanTx,
            amount: Number(loanTx.wallet_credit_amount ?? loanTx.amount ?? walletCreditAmount),
            monthly: Number(loanTx.monthly_installment ?? monthlyInstallment),
            fee: Number(loanTx.service_fee_bdt ?? serviceFee),
            total: Number(loanTx.total_repayable ?? totalRepay),
            principalBdt: Number(loanTx.principal_bdt ?? offer.amount ?? 0),
            principalCurrency: loanTx.principal_currency ?? principalCurrency,
            walletCreditAmount: Number(loanTx.wallet_credit_amount ?? walletCreditAmount),
            walletCreditCurrency: loanTx.wallet_credit_currency ?? walletCreditCurrency,
            transactionType: 'Loan Disbursement',
            reference: transactionId,
            transaction_id: transactionId,
            method: 'Wallet credit',
            note: `Tenure ${months} months`,
            status: loanTx.status_text ?? loanTx.status ?? 'Active',
            created_at: loanTx.created_at ?? new Date().toISOString(),
            newBalance,
            nextDueAt: loanTx.next_due_at,
            timeline: loanTx.timeline ?? [],
          },
        };
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title={repaymentFlow ? 'Repay Loan' : 'Loan Summary'}
        subtitle={
          readOnly
            ? 'Repayment details'
            : repaymentFlow
              ? 'Review the repayment amount'
              : 'Review repayment details'
        }
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={gradients.brand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroHeader}>
            <View style={styles.heroTitleWrap}>
              <Text style={styles.heroLabel}>{repaymentFlow ? 'Loan summary' : 'Offer summary'}</Text>
              <Text style={styles.heroValue}>{primaryHeroValue}</Text>
              <Text style={styles.heroSubtitle}>
                {repaymentFlow ? 'Repayment value in BDT' : 'Loan principal in BDT'}
              </Text>
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{statusText}</Text>
            </View>
          </View>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroMetaBox}>
              <Text style={styles.heroMetaLabel}>
                {repaymentFlow ? 'Wallet debit' : 'Wallet credit'}
              </Text>
              <Text style={styles.heroMetaValue}>{secondaryHeroValue}</Text>
            </View>
            <View style={styles.heroMetaBox}>
              <Text style={styles.heroMetaLabel}>
                {repaymentFlow ? 'Next due' : 'Tenure'}
              </Text>
              <Text style={styles.heroMetaValue}>
                {repaymentFlow
                  ? repaymentPreview?.next_due_at
                    ? new Date(repaymentPreview.next_due_at).toLocaleDateString()
                    : 'Completed'
                  : `${months} months`}
              </Text>
            </View>
            <View style={styles.heroMetaBox}>
              <Text style={styles.heroMetaLabel}>
                {repaymentFlow ? 'Remaining' : 'Monthly'}
              </Text>
              <Text style={styles.heroMetaValue}>
                {repaymentFlow
                  ? formatCurrencyAmount(
                      Number(repaymentPreview?.remaining_balance_bdt_after ?? loan?.remaining_balance_bdt ?? 0),
                      'BDT' as any,
                    )
                  : formatCurrencyAmount(monthlyInstallment, 'BDT' as any)}
              </Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>{repaymentFlow ? 'Repayment Breakdown' : 'Offer Breakdown'}</Text>
          {repaymentFlow ? (
            <>
              <ListItem title="Loan Reference" right={loanReference} />
              <ListItem
                title={repaymentMode === 'full' ? 'Settlement Type' : 'Repayment Type'}
                right={repaymentMode === 'full' ? 'Settle Full Balance' : 'Pay Due Now'}
              />
              <ListItem
                title="Wallet Debit"
                right={formatCurrencyAmount(
                  Number(repaymentPreview?.source_amount ?? 0),
                  String(repaymentPreview?.source_currency ?? activeCurrency).toUpperCase() as any,
                )}
              />
              <ListItem
                title="Repayment Value"
                right={formatCurrencyAmount(Number(repaymentPreview?.amount_bdt ?? 0), 'BDT' as any)}
              />
              <ListItem
                title="Remaining After Payment"
                right={formatCurrencyAmount(Number(repaymentPreview?.remaining_balance_bdt_after ?? loan?.remaining_balance_bdt ?? 0), 'BDT' as any)}
              />
              {repaymentPreview?.fx_label ? <ListItem title="FX Rate" right={String(repaymentPreview.fx_label)} /> : null}
              <View style={styles.statsRow}>
                <StatCard
                  label="Next Due"
                  value={
                    repaymentPreview?.next_due_at
                      ? new Date(repaymentPreview.next_due_at).toLocaleDateString()
                      : 'Completed'
                  }
                />
                <StatCard
                  label="Monthly Installment"
                  value={formatCurrencyAmount(monthlyInstallment, 'BDT' as any)}
                />
              </View>
            </>
          ) : (
            <>
              <ListItem
                title="Loan Principal"
                right={formatCurrencyAmount(offer.amount, principalCurrency as any)}
              />
              <ListItem
                title="Wallet Credit"
                right={formatCurrencyAmount(walletCreditAmount, walletCreditCurrency as any)}
              />
              <ListItem title="Tenure" right={`${months} months`} />
              <ListItem
                title="Monthly Installment"
                right={formatCurrencyAmount(monthlyInstallment, 'BDT' as any)}
              />
              <ListItem title="Service Fee" right={formatCurrencyAmount(serviceFee, 'BDT' as any)} />
              <ListItem title="Interest Rate" right={`${rate}% per month`} />
              <ListItem title="Next Due" right={nextDue} />
              <View style={styles.statsRow}>
                <StatCard
                  label="Total Repayable"
                  value={formatCurrencyAmount(totalRepay, 'BDT' as any)}
                />
                <StatCard label="Loan ID" value={loanReference} />
              </View>
            </>
          )}
        </Card>

        {!repaymentFlow ? (
          <Card>
            <View style={styles.autoPayRow}>
              <View>
                <Text style={styles.autoPayTitle}>Auto-pay repayments</Text>
                <Text style={styles.autoPaySubtitle}>
                  We will debit your wallet automatically.
                </Text>
              </View>
              <Pressable
                style={[styles.toggle, autoPay && styles.toggleOn]}
                onPress={() => setAutoPay((prev) => !prev)}
                disabled={readOnly}
              >
                <View style={[styles.toggleKnob, autoPay && styles.toggleKnobOn]} />
              </Pressable>
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>
            {repaymentFlow ? 'Installment Schedule' : 'Repayment Schedule'}
          </Text>
          {schedule.map((item) => (
            <ListItem
              key={item.title}
              title={item.title}
              subtitle={item.subtitle}
              right={item.right}
            />
          ))}
        </Card>

        {!readOnly ? (
          <Card>
            <Text style={styles.sectionTitle}>Enter PIN</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Enter your PIN"
              placeholderTextColor={colors.muted}
              secureTextEntry
              keyboardType="numeric"
              value={pin}
              onChangeText={setPin}
            />
          </Card>
        ) : null}

        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

        <Button
          label={
            readOnly
              ? (repaymentFlow ? 'Back to Loan Details' : 'Back to Loan')
              : repaymentFlow
                ? (repaymentMode === 'full' ? 'Settle Full Balance' : 'Pay Due Now')
                : 'Confirm Loan'
          }
          onPress={handleConfirm}
          disabled={!canConfirm}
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
    heroCard: {
      borderRadius: radius.xl,
      padding: spacing.m,
      marginBottom: spacing.m,
    },
    heroHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroTitleWrap: {
      flex: 1,
      minWidth: 0,
    },
    heroLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.72)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 26,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.82)',
    },
    heroBadge: {
      borderRadius: radius.max,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    heroBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroMetaRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroMetaBox: {
      flex: 1,
      paddingVertical: spacing.s,
      paddingHorizontal: spacing.s,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.14)',
    },
    heroMetaLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.72)',
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    heroMetaValue: {
      marginTop: 4,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.white,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
      marginBottom: spacing.s,
    },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    autoPayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    autoPayTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    autoPaySubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    toggle: {
      width: 46,
      height: 26,
      borderRadius: 13,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      padding: 3,
    },
    toggleOn: {
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
    },
    toggleKnob: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    toggleKnobOn: {
      marginLeft: 20,
      backgroundColor: colors.primary,
    },
    pinInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: radius.l,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 14,
    },
    errorText: {
      marginVertical: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
  });
