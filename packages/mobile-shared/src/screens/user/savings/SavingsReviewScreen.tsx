import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  TopBar,
  fonts,
  gradients,
  radius,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';
import { useAuth } from '../../../auth/AuthProvider';

export function SavingsReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);
  const params = route.params ?? {};
  const mode: 'open' | 'due' = params.mode === 'due' ? 'due' : 'open';
  const activeCurrency = String(params.currency ?? getActiveCurrency()).toUpperCase();
  const [pin, setPin] = useState('');
  const [preview, setPreview] = useState<Record<string, any> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef(`savings-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setIsLoading(true);
      setErrorText(null);
      try {
        const response = mode === 'due'
          ? await userService.getSavingsDuePreview({
              reference: String(params.reference ?? params.plan?.reference ?? params.plan?.id ?? '').trim(),
              currency: activeCurrency,
            })
          : await userService.getSavingsPreview({
              partner_id: params.partnerId,
              partner_code: params.partnerCode,
              partner_name: params.partnerName,
              plan_name: params.planName,
              monthly_amount_bdt: Number(params.monthlyAmountBdt ?? 0),
              tenure_months: Number(params.tenure ?? 0),
              currency: activeCurrency,
              auto_pay: Boolean(params.autoPay ?? true),
            });

        if (!mounted) return;
        setPreview(response ?? null);
      } catch (error: any) {
        if (!mounted) return;
        setErrorText(extractApiErrorMessage(error, 'Unable to prepare your savings plan review.'));
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [activeCurrency, mode, params.autoPay, params.monthlyAmountBdt, params.partnerCode, params.partnerId, params.partnerName, params.plan?.id, params.plan?.reference, params.planName, params.reference, params.tenure]);

  const quote = preview?.quote ?? null;
  const due = preview?.due ?? null;
  const savingsPlan = preview?.savings_plan ?? null;
  const primaryAmount = mode === 'due'
    ? Number(due?.source_amount ?? 0)
    : Number(quote?.opening_debit ?? quote?.monthly_amount_wallet ?? 0);
  const primaryCurrency = String(mode === 'due' ? due?.source_currency ?? activeCurrency : quote?.wallet_currency ?? activeCurrency).toUpperCase();
  const headline = mode === 'due' ? 'Pay Due Installment' : 'Review DPS Plan';
  const heroSubtitle = mode === 'due'
    ? 'Confirm this due installment before restoring the plan to active status.'
    : 'NyZen will debit the first installment now and schedule the next monthly collection automatically.';

  const detailRows = useMemo(() => {
    if (mode === 'due') {
      return [
        { label: 'Plan', value: String(savingsPlan?.plan_name ?? params.plan?.title ?? 'Savings Plan') },
        { label: 'Partner', value: String(savingsPlan?.partner_name ?? params.plan?.partner ?? 'Partner Bank') },
        { label: 'Installment', value: `#${Number(due?.installment_number ?? 1)}` },
        { label: 'Contribution', value: formatCurrencyAmount(Number(due?.amount_bdt ?? 0), 'BDT' as any) },
        { label: 'Wallet Debit', value: formatCurrencyAmount(Number(due?.source_amount ?? 0), primaryCurrency as any) },
        { label: 'Status', value: String(due?.status_text ?? savingsPlan?.status_text ?? 'Payment Due') },
      ];
    }

    return [
      { label: 'Plan', value: String(quote?.plan_name ?? params.planName ?? 'Savings Plan') },
      { label: 'Partner', value: String(quote?.partner_name ?? params.partnerName ?? 'Partner Bank') },
      { label: 'Monthly Deposit', value: formatCurrencyAmount(Number(quote?.monthly_amount_bdt ?? params.monthlyAmountBdt ?? 0), 'BDT' as any) },
      { label: 'Tenure', value: `${Number(quote?.tenure_months ?? params.tenure ?? 12)} months` },
      { label: 'Annual Rate', value: `${Number(quote?.annual_rate ?? params.rate ?? 0).toFixed(2)}% p.a.` },
      { label: 'Wallet Debit Today', value: formatCurrencyAmount(Number(quote?.opening_debit ?? 0), primaryCurrency as any) },
    ];
  }, [due?.amount_bdt, due?.installment_number, due?.source_amount, due?.status_text, mode, params.monthlyAmountBdt, params.partnerName, params.plan?.partner, params.plan?.title, params.planName, params.rate, params.tenure, primaryCurrency, quote?.annual_rate, quote?.monthly_amount_bdt, quote?.opening_debit, quote?.partner_name, quote?.plan_name, quote?.tenure_months, savingsPlan?.partner_name, savingsPlan?.plan_name, savingsPlan?.status_text]);

  const projectionRows = useMemo(() => {
    if (mode === 'due') {
      return [
        {
          label: 'Due Contribution',
          value: formatCurrencyAmount(Number(due?.amount_bdt ?? 0), 'BDT' as any),
        },
        {
          label: 'Wallet Debit',
          value: formatCurrencyAmount(Number(due?.source_amount ?? 0), primaryCurrency as any),
        },
        {
          label: 'Grace Expires',
          value: String(due?.grace_expires_at ? new Date(due.grace_expires_at).toLocaleDateString() : 'On schedule'),
        },
      ];
    }

    return [
      {
        label: 'Total Contributions',
        value: formatCurrencyAmount(Number(quote?.total_contribution_bdt ?? 0), 'BDT' as any),
      },
      {
        label: 'Estimated Profit',
        value: formatCurrencyAmount(Number(quote?.expected_profit_bdt ?? 0), 'BDT' as any),
      },
      {
        label: 'Estimated Maturity',
        value: formatCurrencyAmount(Number(quote?.estimated_maturity_bdt ?? 0), 'BDT' as any),
      },
    ];
  }, [due?.amount_bdt, due?.grace_expires_at, due?.source_amount, mode, primaryCurrency, quote?.estimated_maturity_bdt, quote?.expected_profit_bdt, quote?.total_contribution_bdt]);

  const handleConfirm = async () => {
    if (isSubmitting) return;
    if (pin.trim().length < 4) {
      setSubmitError('Enter your transaction PIN.');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    setIsSubmitting(false);

    launchTransactionProcessing(navigation, {
      title: mode === 'due' ? 'Collecting Installment' : 'Opening DPS Plan',
      subtitle: mode === 'due'
        ? 'NyZen is validating the due installment and updating your savings plan.'
        : 'NyZen is opening the savings plan and collecting the first installment.',
      accent: colors.primary,
      steps: mode === 'due'
        ? ['Checking due amount', 'Collecting installment', 'Refreshing plan status']
        : ['Validating plan', 'Collecting first installment', 'Activating savings plan'],
      minDurationMs: 1800,
      execute: async () => {
        const response = mode === 'due'
          ? await userService.paySavingsDue(
              {
                reference: String(params.reference ?? params.plan?.reference ?? params.plan?.id ?? '').trim(),
                currency: activeCurrency,
                pin: pin.trim(),
                note: `Savings due installment for ${String(savingsPlan?.plan_name ?? params.plan?.title ?? 'Savings Plan')}`,
              },
              idempotencyKeyRef.current,
            )
          : await userService.createSavingsPlan(
              {
                partner_id: params.partnerId,
                partner_code: params.partnerCode,
                partner_name: params.partnerName,
                plan_name: params.planName,
                monthly_amount_bdt: Number(params.monthlyAmountBdt ?? 0),
                tenure_months: Number(params.tenure ?? 0),
                currency: activeCurrency,
                auto_pay: Boolean(params.autoPay ?? true),
                pin: pin.trim(),
                note: `DPS plan: ${String(params.planName ?? 'Savings Plan')}`,
              },
              idempotencyKeyRef.current,
            );

        const newBalance = Number(response?.wallet?.new_balance ?? NaN);
        if (!Number.isNaN(newBalance) && session?.user) {
          await updateSession({
            user: {
              ...session.user,
              balance: newBalance,
            },
          });
        }

        const plan = response?.savings_plan ?? {};
        const transaction = response?.transaction ?? {};
        return {
          nextScreen: 'SavingsSuccessScreen',
          nextParams: {
            mode,
            savingsPlan: plan,
            transaction,
            amount: Number(plan.monthly_amount_wallet ?? transaction.amount ?? primaryAmount),
            amountBdt: Number(plan.monthly_amount_bdt ?? quote?.monthly_amount_bdt ?? due?.amount_bdt ?? 0),
            reference: String(transaction.reference ?? transaction.tx_ref ?? plan.reference ?? '').trim(),
            accountNumber: String(plan.masked_account_number ?? plan.account_number ?? '').trim(),
            fullAccountNumber: String(plan.account_number ?? '').trim(),
            newBalance,
            walletCurrency: String(plan.wallet_currency ?? transaction.currency ?? activeCurrency).toUpperCase(),
          },
        };
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Savings" subtitle={mode === 'due' ? 'Due Payment' : 'Plan Review'} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={gradients.brand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroTopRow}>
            <View style={styles.heroPill}>
              <AppIcon
                ionicon={mode === 'due' ? 'refresh-outline' : 'shield-checkmark-outline'}
                size={13}
                color={colors.white}
              />
              <Text style={styles.heroPillText}>{headline}</Text>
            </View>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeLabel}>{mode === 'due' ? 'Status' : 'Wallet Debit'}</Text>
              <Text style={styles.heroBadgeText}>{primaryCurrency}</Text>
            </View>
          </View>

          <Text style={styles.heroValue}>{formatCurrencyAmount(primaryAmount, primaryCurrency as any)}</Text>
          <Text style={styles.heroSubtitle}>{heroSubtitle}</Text>

          <View style={styles.heroHighlightsRow}>
            <View style={styles.heroHighlightCard}>
              <Text style={styles.heroHighlightLabel}>{mode === 'due' ? 'Installment' : 'Today'}</Text>
              <Text style={styles.heroHighlightValue}>
                {mode === 'due'
                  ? `#${Number(due?.installment_number ?? 1)}`
                  : formatCurrencyAmount(Number(quote?.monthly_amount_bdt ?? params.monthlyAmountBdt ?? 0), 'BDT' as any)}
              </Text>
            </View>
            <View style={styles.heroHighlightCard}>
              <Text style={styles.heroHighlightLabel}>{mode === 'due' ? 'Plan status' : 'Tenure'}</Text>
              <Text style={styles.heroHighlightValue}>
                {mode === 'due'
                  ? String(due?.status_text ?? savingsPlan?.status_text ?? 'Payment Due')
                  : `${Number(quote?.tenure_months ?? params.tenure ?? 12)} months`}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {isLoading ? (
          <Card>
            <Text style={styles.helperText}>Preparing savings review...</Text>
          </Card>
        ) : null}
        {errorText ? (
          <Card>
            <Text style={styles.errorText}>{errorText}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={styles.sectionTitle}>Plan Details</Text>
          {detailRows.map((item) => (
            <View key={item.label} style={styles.detailRow}>
              <Text style={styles.detailLabel}>{item.label}</Text>
              <Text style={styles.detailValue}>{item.value}</Text>
            </View>
          ))}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>{mode === 'due' ? 'Payment Summary' : 'Projected Outcome'}</Text>
          {projectionRows.map((item) => (
            <View key={item.label} style={styles.detailRow}>
              <Text style={styles.detailLabel}>{item.label}</Text>
              <Text style={styles.detailValue}>{item.value}</Text>
            </View>
          ))}
          {mode === 'open' && quote?.fx_label ? (
            <Text style={styles.noteText}>{quote.fx_label}</Text>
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
          <Text style={styles.helperText}>
            {mode === 'due'
              ? 'This will clear the current due installment and refresh the savings plan status.'
              : 'NyZen will collect the first installment immediately after confirmation.'}
          </Text>
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        </Card>

        <View style={styles.actionRow}>
          <Button label="Edit" variant="secondary" onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
          <Button
            label={mode === 'due' ? 'Pay Due Installment' : 'Confirm & Open'}
            onPress={handleConfirm}
            disabled={isLoading || Boolean(errorText) || pin.trim().length < 4}
          />
        </View>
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
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    heroPillText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.white,
    },
    heroBadge: {
      alignItems: 'flex-end',
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.12)',
      minWidth: 86,
    },
    heroBadgeLabel: {
      fontFamily: fonts.regular,
      fontSize: 10,
      color: 'rgba(255,255,255,0.72)',
    },
    heroBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.white,
    },
    heroValue: {
      marginTop: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 24,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: 'rgba(255,255,255,0.88)',
      lineHeight: 18,
    },
    heroHighlightsRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    heroHighlightCard: {
      flex: 1,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    heroHighlightLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.74)',
    },
    heroHighlightValue: {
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
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: isDark ? colors.border : colors.borderLight,
      gap: spacing.s,
    },
    detailLabel: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    detailValue: {
      flexShrink: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      textAlign: 'right',
    },
    pinInput: {
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: radius.l,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    helperText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
      lineHeight: 18,
    },
    noteText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    actionRow: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
  });
