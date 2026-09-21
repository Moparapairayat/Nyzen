import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  AmountKeypad,
  ChoiceChip,
  PageHeader,
  ProviderMark,
  applyAmountKey,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { type AirtimeOperator, formatPhone, quickAmounts } from './airtimeCatalog';

const FALLBACK_AMOUNTS = [100, 200, 500, 1000];

/** Recharge, step 2: how much — a free amount, or one of the operator's set plans. */
export function AirtimeAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = route.params ?? {};
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const operator = (params.operator ?? null) as AirtimeOperator | null;
  const walletCurrency = (operator?.walletCurrency || getActiveCurrency()) as any;
  const [amountText, setAmountText] = useState(() => (params.amount ? String(params.amount) : ''));

  const packs = operator?.packs ?? [];
  // Some operators only sell set plans; then the keypad would just lead to a refusal.
  const plansOnly = Boolean(
    operator && (operator.denomination === 'FIXED' || ((operator.isData || operator.isBundle) && packs.length)),
  );
  const amount = Number(amountText) || 0;
  const min = operator?.minAmount ?? null;
  const max = operator?.maxAmount ?? null;
  const problem =
    amount <= 0
      ? null
      : min && amount < min
        ? `The smallest ${operator?.name ?? 'operator'} top-up is ${formatCurrencyAmount(min, walletCurrency)}.`
        : max && amount > max
          ? `The largest ${operator?.name ?? 'operator'} top-up is ${formatCurrencyAmount(max, walletCurrency)}.`
          : null;
  const hint = [
    min && max ? `${formatCurrencyAmount(min, walletCurrency)} to ${formatCurrencyAmount(max, walletCurrency)}` : null,
    operator?.destinationCurrency && operator.destinationCurrency !== String(walletCurrency)
      ? `Delivered in ${operator.destinationCurrency}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const chips = quickAmounts(operator, FALLBACK_AMOUNTS).filter(
    (value) => (!min || value >= min) && (!max || value <= max),
  );
  const chosenPack = packs.find((pack) => Math.abs(pack.amount - amount) < 0.01) ?? null;
  const ready = amount > 0 && !problem && (!plansOnly || Boolean(chosenPack));

  const handleContinue = () => {
    if (!ready) return;
    navigation.navigate('AirtimeReviewScreen', {
      ...params,
      amount,
      walletCurrency: String(walletCurrency),
      packDescription: chosenPack?.description ?? undefined,
    });
  };

  const to = (
    <View style={styles.to}>
      <ProviderMark name={String(params.operatorName ?? 'Operator')} imageUrl={params.operatorLogo} size={28} />
      <Text style={styles.toText} numberOfLines={1}>
        {String(params.operatorName ?? 'Operator')} · {formatPhone(String(params.phone ?? ''), params.callingCode)}
      </Text>
    </View>
  );

  if (plansOnly) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Choose a plan" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
        <ScrollView contentContainerStyle={styles.plans} showsVerticalScrollIndicator={false}>
          <View style={styles.toWrap}>{to}</View>
          {packs.map((pack) => {
            const on = Math.abs(pack.amount - amount) < 0.01;
            return (
              <Pressable
                key={`${pack.amount}-${pack.description ?? ''}`}
                style={({ pressed }) => [styles.plan, on && styles.planOn, pressed && styles.pressed]}
                onPress={() => setAmountText(String(pack.amount))}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View style={styles.planText}>
                  <Text style={styles.planAmount}>{formatCurrencyAmount(pack.amount, walletCurrency)}</Text>
                  {pack.description ? (
                    <Text style={styles.planBody} numberOfLines={2}>
                      {pack.description}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.radio, on && styles.radioOn]}>
                  {on ? <AppIcon name="check" size={13} color={colors.white} weight="bold" /> : null}
                </View>
              </Pressable>
            );
          })}
          {!packs.length ? <Text style={styles.empty}>This operator has no plans available right now.</Text> : null}
        </ScrollView>
        <View style={styles.footer}>
          <ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <View style={styles.body}>
        {to}

        <View
          style={styles.amountRow}
          accessibilityLabel={`Amount ${amount ? formatCurrencyAmount(amount, walletCurrency) : 'empty'}`}
        >
          <Text style={[styles.currency, !amountText && styles.placeholder]}>{String(walletCurrency)}</Text>
          <Text style={[styles.amount, !amountText && styles.placeholder]} numberOfLines={1} adjustsFontSizeToFit>
            {amountText || '0'}
          </Text>
        </View>
        <Text style={[styles.hint, problem ? { color: colors.danger } : null]}>{problem ?? hint}</Text>

        {chips.length ? (
          <View style={styles.chips}>
            {chips.map((value) => (
              <ChoiceChip
                key={String(value)}
                label={formatCurrencyAmount(value, walletCurrency)}
                selected={amount === value}
                onPress={() => setAmountText(String(value))}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <ActionButton label="Continue" onPress={handleContinue} disabled={!ready} />
        <View style={styles.keypad}>
          <AmountKeypad onKey={(key) => setAmountText((previous) => applyAmountKey(previous, key))} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.99 }],
    },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.m,
    },
    toWrap: {
      alignItems: 'center',
      marginBottom: spacing.m,
    },
    to: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 6,
      paddingRight: spacing.m - 2,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    amountRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
      maxWidth: '100%',
    },
    currency: {
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      flexShrink: 1,
      fontSize: 54,
      lineHeight: 64,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -1,
    },
    placeholder: {
      color: colors.muted,
    },
    hint: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    chips: {
      marginTop: spacing.l,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.s,
    },
    plans: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
      gap: spacing.s,
    },
    plan: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    planOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    planText: {
      flex: 1,
    },
    planAmount: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    planBody: {
      marginTop: 3,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    radioOn: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    empty: {
      paddingVertical: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    keypad: {
      marginTop: spacing.m,
    },
  });
