import React, { useMemo, useState } from 'react';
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
} from '../../../ui';
import { extractCardApiErrorMessage } from '../../../lib/api/helpers';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { cardsApi } from '../api';
import { useTheme } from '../../../lib/hooks/useTheme';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { walletApi } from '../../../lib/api/wallet';
import { refreshCardData } from '../cardData';
import { CARD_FUND_FEE, cardFundFee } from '../components/cardTheme';
import { serverAnswered, useIdempotencyKey } from '../idempotency';
import { refreshMoneyData } from '../../../lib/api/queryClient';

const TOP_UPS = [10, 25, 50, 100];

/** Balances a card can be topped up from: dollars, or USDT loaded one for one as dollars. */
const SOURCES = ['USD', 'USDT'] as const;
type Source = (typeof SOURCES)[number];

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

  const [source, setSource] = useState<Source>('USD');
  const summary = useQuery({
    queryKey: ['wallet-summary', 'card-top-up'],
    queryFn: () => walletApi.getWalletSummary(),
    enabled: funding,
    staleTime: 15_000,
  });
  const balanceOf = (code: Source): number | null => {
    const rows: any[] = Array.isArray((summary.data as any)?.wallets) ? (summary.data as any).wallets : [];
    const row = rows.find((item) => String(item?.currency ?? '').toUpperCase() === code);
    if (row) return Number(row?.available_balance ?? row?.balance ?? 0) || 0;
    return code === 'USD' ? walletBalance : null;
  };
  const shown = funding ? source : currency;

  const [amountText, setAmountText] = useState(params.amount ? String(params.amount) : '');
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // A retry after a dropped connection can't move the money twice.
  const moveKey = useIdempotencyKey('card-move');
  const [pinError, setPinError] = useState<string | null>(null);

  // A top-up costs the card partner's fee on top; the card gets the whole amount.
  const feeQuery = useQuery({
    queryKey: ['card-fund-fee'],
    queryFn: () => cardsApi.getVirtualCards(),
    enabled: funding,
    staleTime: 5 * 60_000,
  });
  const feeTerms = feeQuery.data?.fund_fee ?? CARD_FUND_FEE;

  const available = funding ? balanceOf(source) : cardBalance;
  const amount = Number(amountText) || 0;
  const fee = funding ? cardFundFee(amount, feeTerms) : 0;
  const total = Math.round((amount + fee) * 100) / 100;
  const shortOf = available !== null && total > available + 0.00001;
  const ready = amount > 0 && !shortOf && Boolean(cardId);

  const move = async (pin: string) => {
    if (busy) return;
    setBusy(true);
    setPinError(null);
    try {
      const payload = funding ? { amount, pin, source_currency: source } : { amount, pin };
      const result = funding
        ? await cardsApi.addVirtualCardFund(cardId, payload, moveKey.key())
        : await cardsApi.withdrawVirtualCardFund(cardId, payload, moveKey.key());
      moveKey.renew();
      // The card partner may finish a top-up or withdrawal a little later.
      const onItsWay = Boolean((result as any)?.pending);

      refreshCardData(queryClient);
      refreshMoneyData(queryClient);
      const moved = formatCurrencyAmount(amount, funding ? 'USD' : currency);
      setPinOpen(false);
      // The card's own screen reloads whenever it comes back into view.
      navigation.navigate({
        name: String(params.returnTo ?? 'SingleCardsScreen'),
        params: {
          cardId,
          flash: funding
            ? onItsWay
              ? `We’re confirming your ${moved} top-up with our card partner.`
              : `${moved} added to your card.`
            : onItsWay
              ? `${moved} is on its way to your ${String(currency)} balance.`
              : `${moved} moved to your ${String(currency)} balance.`,
        },
        merge: true,
      });
    } catch (error) {
      if (serverAnswered(error)) moveKey.renew();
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

        {funding ? (
          <View style={styles.chips}>
            {SOURCES.map((code) => {
              const balance = balanceOf(code);
              return (
                <ChoiceChip
                  key={code}
                  label={`From ${code}${balance !== null ? ` · ${formatCurrencyAmount(balance, code)}` : ''}`}
                  selected={source === code}
                  onPress={() => setSource(code)}
                />
              );
            })}
          </View>
        ) : null}

        <View
          style={styles.amountRow}
          accessibilityLabel={`Amount ${amount ? formatCurrencyAmount(amount, shown) : 'empty'}`}
        >
          <Text style={[styles.currency, !amountText && styles.placeholder]}>{String(shown)}</Text>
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
              ? `With the fee that's more than the ${formatCurrencyAmount(available, shown)} available.`
              : `${formatCurrencyAmount(available, shown)} available`}
        </Text>
        {funding && amount > 0 ? (
          <Text style={styles.hint}>
            {`Fee ${formatCurrencyAmount(fee, shown)} · you pay ${formatCurrencyAmount(total, shown)}`}
          </Text>
        ) : null}
        {funding && source === 'USDT' ? (
          <Text style={styles.hint}>1 USDT loads as 1 USD on your card.</Text>
        ) : null}

        {funding ? (
          <View style={styles.chips}>
            {TOP_UPS.filter((value) => available === null || value + cardFundFee(value, feeTerms) <= available).map((value) => (
              <ChoiceChip
                key={String(value)}
                label={formatCurrencyAmount(value, shown)}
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
          label={ready ? `${funding ? 'Add' : 'Withdraw'} ${formatCurrencyAmount(amount, shown)}` : 'Continue'}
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

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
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
