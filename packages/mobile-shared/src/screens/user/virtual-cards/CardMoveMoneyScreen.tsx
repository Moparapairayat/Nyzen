import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  ActionButton,
  AmountKeypad,
  ChoiceChip,
  PageHeader,
  PinSheet,
  ServiceNote,
  applyAmountKey,
  fonts,
  spacing,
} from '../../../components/ui';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import { refreshMoneyData } from '../../../services/ui/queryClient';
import { newIdempotencyKey } from '../../../services/ui/idempotency';
import { useTheme } from '../../../hooks/useTheme';
import { useQueryClient } from '@tanstack/react-query';

const TOP_UPS = [10, 25, 50, 100];

/** Moving money between the wallet and a card, on the same keypad as every other amount. */
export function CardMoveMoneyScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = route.params ?? {};
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const funding = String(params.mode ?? 'fund') !== 'withdraw';
  const currency = String(params.currency ?? 'USD') as any;
  const cardId = String(params.cardId ?? '');
  const cardName = String(params.cardName ?? 'your card');
  const last4 = String(params.last4 ?? '');
  const cardBalance = Number(params.cardBalance ?? 0) || 0;
  const walletBalance = params.walletBalance === null ? null : Number(params.walletBalance ?? 0);

  const [amountText, setAmountText] = useState(params.amount ? String(params.amount) : '');
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const idempotencyKeyRef = useRef(newIdempotencyKey('card-move'));
  const [pinError, setPinError] = useState<string | null>(null);

  const available = funding ? walletBalance : cardBalance;
  const amount = Number(amountText) || 0;
  const shortOf = available !== null && amount > available + 0.00001;
  const ready = amount > 0 && !shortOf && Boolean(cardId);

  const move = async (pin: string) => {
    if (busy) return;
    setBusy(true);
    setPinError(null);
    try {
      const payload = { amount, pin };
      if (funding) await userService.addVirtualCardFund(cardId, payload, idempotencyKeyRef.current);
      else await userService.withdrawVirtualCardFund(cardId, payload, idempotencyKeyRef.current);

      refreshMoneyData(queryClient);
      const moved = formatCurrencyAmount(amount, currency);
      setPinOpen(false);
      // The card's own screen reloads whenever it comes back into view.
      navigation.navigate({
        name: String(params.returnTo ?? 'SingleCardsScreen'),
        params: {
          cardId,
          flash: funding ? `${moved} added to your card.` : `${moved} moved to your ${String(currency)} balance.`,
        },
        merge: true,
      });
    } catch (error) {
      setPinError(extractCardApiErrorMessage(error, funding ? 'fund' : 'withdraw'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title={funding ? 'Add funds' : 'Withdraw'}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />

      <View style={styles.body}>
        <View style={styles.to}>
          <Text style={styles.toText} numberOfLines={1}>
            {funding ? 'To' : 'From'} {cardName}
            {last4 ? ` · •• ${last4}` : ''}
          </Text>
        </View>

        <View
          style={styles.amountRow}
          accessibilityLabel={`Amount ${amount ? formatCurrencyAmount(amount, currency) : 'empty'}`}
        >
          <Text style={[styles.currency, !amountText && styles.placeholder]}>{String(currency)}</Text>
          <Text style={[styles.amount, !amountText && styles.placeholder]} numberOfLines={1} adjustsFontSizeToFit>
            {amountText || '0'}
          </Text>
        </View>
        <Text style={[styles.hint, shortOf ? { color: colors.danger } : null]}>
          {available === null
            ? funding
              ? 'Paid from your wallet balance.'
              : 'Moved back to your wallet balance.'
            : shortOf
              ? `That's more than the ${formatCurrencyAmount(available, currency)} available.`
              : `${formatCurrencyAmount(available, currency)} available`}
        </Text>

        {funding ? (
          <View style={styles.chips}>
            {TOP_UPS.filter((value) => available === null || value <= available).map((value) => (
              <ChoiceChip
                key={String(value)}
                label={formatCurrencyAmount(value, currency)}
                selected={amount === value}
                onPress={() => setAmountText(String(value))}
              />
            ))}
          </View>
        ) : null}

        {!funding && cardBalance > 0 ? (
          <ServiceNote style={styles.note}>
            Anything left on the card keeps working; only what you move comes back to your balance.
          </ServiceNote>
        ) : null}
      </View>

      <View style={styles.footer}>
        <ActionButton
          label={ready ? `${funding ? 'Add' : 'Withdraw'} ${formatCurrencyAmount(amount, currency)}` : 'Continue'}
          onPress={() => setPinOpen(true)}
          disabled={!ready}
          secure
        />
        <View style={styles.keypad}>
          <AmountKeypad onKey={(key) => setAmountText((previous) => applyAmountKey(previous, key))} />
        </View>
      </View>

      <PinSheet
        visible={pinOpen}
        title={funding ? 'Add money to card' : 'Move money to wallet'}
        summary={`${formatCurrencyAmount(amount, currency)} ${funding ? '→' : '←'} card${last4 ? ` •••• ${last4}` : ''}`}
        icon={funding ? 'addMoney' : 'incoming'}
        busy={busy}
        error={pinError}
        onClose={() => setPinOpen(false)}
        onSubmit={move}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.m,
    },
    to: {
      maxWidth: '100%',
      paddingHorizontal: spacing.m - 2,
      height: 40,
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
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
    note: {
      marginTop: spacing.l,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    keypad: {
      marginTop: spacing.m,
    },
  });
