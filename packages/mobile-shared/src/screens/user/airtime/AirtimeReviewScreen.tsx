import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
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
import { userService } from '../../../services/ui/user';
import { checkPromoCode, type AppliedPromo } from '../../../services/promoCodes';
import { useAuth } from '../../../auth/AuthProvider';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { launchTransactionProcessing } from '../system/transactionProcessing';
import { type AirtimeOperator, flagEmoji, formatPhone } from './airtimeCatalog';

/** Recharge, step 3: what leaves the wallet, then the PIN. */
export function AirtimeReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params ?? {};
  const [pinOpen, setPinOpen] = useState(false);
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const idempotencyKeyRef = useRef(`airtime-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const operator = (params.operator ?? null) as AirtimeOperator | null;
  const walletCurrency = (String(params.walletCurrency ?? '') || getActiveCurrency()) as any;
  const amount = Number(params.amount ?? 0) || 0;
  const phone = String(params.phone ?? '');
  const operatorName = String(params.operatorName ?? 'the operator');
  const countryName = String(params.countryName ?? '');
  const available = Number(session?.user?.balance ?? 0) || 0;
  const shortOf = amount > 0 && available + 0.00001 < amount;
  const abroad = Boolean(operator?.destinationCurrency && operator.destinationCurrency !== String(walletCurrency));

  const rows = [
    { label: 'Operator', value: operatorName },
    { label: 'Mobile number', value: formatPhone(phone, params.callingCode) },
    ...(countryName ? [{ label: 'Country', value: `${flagEmoji(params.countryCode)}  ${countryName}` }] : []),
    ...(params.packDescription ? [{ label: 'Plan', value: String(params.packDescription) }] : []),
  ];
  const moneyRows = [
    { label: 'Recharge amount', value: formatCurrencyAmount(amount, walletCurrency) },
    { label: 'Fee', value: formatCurrencyAmount(0, walletCurrency), free: true },
    ...(abroad ? [{ label: 'Delivered in', value: String(operator?.destinationCurrency), muted: true }] : []),
  ];

  const send = (pin: string) => {
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: 'Sending your recharge',
      subtitle: `Topping up ${formatPhone(phone, params.callingCode)} on ${operatorName}.`,
      accent: colors.primary,
      icon: 'airtime',
      summary: { amount: formatCurrencyAmount(amount, walletCurrency), name: operatorName },
      steps: ['Checking the operator', 'Authorising the debit', 'Sending the top-up'],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.createAirtimeTopup(
          {
            country_code: String(params.countryCode ?? ''),
            phone_number: phone,
            operator_id: Number(params.operatorId ?? 0),
            operator_name: operatorName,
            amount,
            pin,
          },
          idempotencyKeyRef.current,
        );
        const wallet = response?.wallet ?? {};
        const topUp = wallet?.bill_payment ?? {};
        const transaction = wallet?.transaction ?? {};
        const newBalance = wallet?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        return {
          nextScreen: 'AirtimeRechargeSuccessScreen',
          nextParams: {
            countryCode: params.countryCode,
            countryName,
            callingCode: params.callingCode,
            phone,
            operatorName,
            operatorLogo: params.operatorLogo,
            packDescription: params.packDescription,
            amount: topUp.amount ?? amount,
            walletCurrency:
              wallet?.new_balance_currency ?? response?.airtime?.wallet_currency ?? String(walletCurrency),
            charge: topUp.fee ?? 0,
            status: topUp.status ?? 'PROCESSING',
            statusText: topUp.status_text ?? 'Processing',
            created_at: topUp.created_at ?? transaction.created_at ?? new Date().toISOString(),
            reference: transaction.reference ?? transaction.trx ?? topUp.bill_payment_id,
            new_balance: newBalance,
            deliveredAmount: response?.airtime?.delivered_amount ?? null,
            deliveredCurrency: response?.airtime?.delivered_currency ?? operator?.destinationCurrency ?? null,
            providerStatus: response?.airtime?.provider_status ?? null,
            verificationHash: response?.receipt?.verification_hash,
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
          label={`Recharge ${formatCurrencyAmount(amount, walletCurrency)}`}
          onPress={() => setPinOpen(true)}
          disabled={amount <= 0 || shortOf || !params.operatorId}
          secure
        />
      }
    >
      <HeroAmount
        mark={<ProviderMark name={operatorName} imageUrl={params.operatorLogo} size={56} />}
        label="You're topping up"
        amount={formatCurrencyAmount(amount, walletCurrency)}
        sub={`${formatPhone(phone, params.callingCode)}${countryName ? ` · ${countryName}` : ''}`}
      />

      <DetailCard rows={rows} />

      <DetailCard
        style={styles.money}
        rows={moneyRows}
        total={{ label: 'You pay', value: formatCurrencyAmount(amount, walletCurrency) }}
      />

      {shortOf ? (
        <>
          <ServiceNote tone="danger">
            Your balance is {formatCurrencyAmount(available, walletCurrency)}. Add money to send this recharge.
          </ServiceNote>
          <Pressable
            style={styles.link}
            onPress={() => navigation.navigate('AddMoneyScreen', { currency: String(walletCurrency) })}
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>Add money</Text>
          </Pressable>
        </>
      ) : (
        <ServiceNote icon="clock">
          {abroad
            ? `The operator delivers this in ${operator?.destinationCurrency}. Top-ups usually arrive within a minute.`
            : 'Top-ups usually arrive within a minute. Check the number once more before you send it.'}
        </ServiceNote>
      )}

      <View style={styles.promo}>
        <PromoCodeField
          value={promo}
          currency={walletCurrency}
          disabled={amount <= 0}
          onChange={setPromo}
          onApply={(code) => checkPromoCode('airtime', code, { amount: amount })}
        />
      </View>

      <PinSheet
        visible={pinOpen}
        title="Confirm recharge"
        summary={`${formatCurrencyAmount(amount, walletCurrency)} → ${formatPhone(phone, params.callingCode)}`}
        icon="airtime"
        onClose={() => setPinOpen(false)}
        onSubmit={send}
      />
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    promo: {
      marginTop: spacing.m,
    },
    money: {
      marginTop: spacing.m,
    },
    link: {
      alignSelf: 'flex-start',
      marginTop: spacing.s,
      paddingVertical: spacing.xs,
    },
    linkText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
