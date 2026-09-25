import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import {
  ActionButton,
  AmountKeypad,
  PageHeader,
  ProviderMark,
  applyAmountKey,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatMoney, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { flagForCurrency } from '../accounts/accountKit';
import { TransferSteps } from '../bank-transfer/TransferSteps';
import { type MfsDraft, useMfsCatalog } from './mfsCatalog';
import { maskNumber, walletCorridorFor } from './mfsCorridors';

type Side = 'send' | 'receive';

/** A priced wallet transfer. */
export type MfsQuote = {
  id?: string;
  send: number;
  receive: number;
  fee: number;
  total: number;
  rate: number;
  cashOut: number;
  incentive: number;
  expiresAt?: number;
  limitLeft?: number;
};

function readQuote(data: any, side: Side, typed: number): MfsQuote | null {
  const quote = data?.quote;
  if (!quote) return null;
  const receive = Number(quote.recipient_gets ?? quote.payout_amount ?? (side === 'receive' ? typed : 0));
  const fee = Number(quote.source_fee ?? quote.fee ?? 0);
  const total = Number(quote.total_debit ?? 0);
  const send = Number(quote.send_amount ?? quote.source_amount ?? (total ? total - fee : side === 'send' ? typed : 0));
  const rate = Number(quote.rate ?? quote.fx_rate ?? (send > 0 ? receive / send : 1)) || 1;
  const expires = quote.expires_at ? new Date(quote.expires_at).getTime() : NaN;
  return {
    id: quote.quote_id ?? quote.id,
    send,
    receive,
    fee,
    total: total || send + fee,
    rate,
    cashOut: Number(quote.cash_out_fee ?? 0) || 0,
    incentive: Number(quote.incentive_amount ?? 0) || 0,
    expiresAt: Number.isFinite(expires) ? expires : undefined,
    limitLeft: Number.isFinite(Number(quote.limit_remaining)) ? Number(quote.limit_remaining) : undefined,
  };
}

const group = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const grouped = (value: string) => {
  const [whole, fraction] = value.split('.');
  return fraction !== undefined ? `${group(whole)}.${fraction}` : group(whole);
};

/** Send to a mobile wallet, step 3: which balance pays, what they get, and whether to cover their cash-out. */
export function MfsAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = route.params?.draft as MfsDraft;
  const corridor = walletCorridorFor(draft?.country);
  const wallet = corridor?.wallets.find((item) => item.id === draft?.walletId);
  const payout = corridor?.currency ?? 'USD';
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useMfsCatalog();

  const [source, setSource] = useState(getActiveCurrency());
  const [side, setSide] = useState<Side>('receive');
  const [text, setText] = useState('');
  const [coverCashOut, setCoverCashOut] = useState(false);
  const [quote, setQuote] = useState<MfsQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [requote, setRequote] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    const own = catalog.balances.find((row) => row.currency === source);
    if ((!own || own.amount <= 0) && catalog.balances.length) {
      const best = [...catalog.balances].sort((a, b) => b.amount - a.amount)[0];
      if (best && best.amount > 0) setSource(best.currency);
    }
    // Only when the balances first arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.balances.length]);

  const typed = Number(text) || 0;
  const balance = catalog.balances.find((row) => row.currency === source)?.amount;

  useEffect(() => {
    setError(null);
    if (typed <= 0 || !corridor || !wallet) {
      setQuote(null);
      setQuoting(false);
      return undefined;
    }
    const id = ++request.current;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const data = await userService.getMfsPreview({
          provider_id: wallet.id,
          provider_name: wallet.name,
          service_type: 'Send',
          wallet_type: 'Personal',
          account_number: draft.address,
          recipient_name: draft.recipientName,
          purpose: draft.purpose ?? 'Personal',
          amount: typed,
          currency: source,
          country: corridor.country,
          payout_currency: payout,
          amount_side: side,
          cover_cash_out: coverCashOut,
        });
        if (id === request.current) setQuote(readQuote(data, side, typed));
      } catch (quoteError) {
        if (id === request.current) {
          setQuote(null);
          setError(extractApiErrorMessage(quoteError, 'We couldn’t price this transfer. Try again.'));
        }
      } finally {
        if (id === request.current) setQuoting(false);
      }
    }, 450);
    return () => clearTimeout(timer);
    // draft doesn't change on this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, side, source, coverCashOut, requote]);

  useEffect(() => {
    if (!quote?.expiresAt) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote?.expiresAt]);
  const secondsLeft = quote?.expiresAt ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : null;
  useEffect(() => {
    if (secondsLeft === 0) setRequote((value) => value + 1);
  }, [secondsLeft]);

  if (!corridor || !wallet) return null;

  const money = (value: number, code: string) => formatMoney(value, code);
  const sendShown = side === 'send' ? grouped(text) : quote ? grouped(quote.send.toFixed(2)) : '';
  const receiveShown = side === 'receive' ? grouped(text) : quote ? grouped(quote.receive.toFixed(2)) : '';
  const overBalance = Boolean(quote && balance !== undefined && quote.total > balance + 0.00001);
  const overWallet = Boolean(quote && wallet.maxPerTransfer && quote.receive > wallet.maxPerTransfer);
  const overLimit = Boolean(quote && quote.limitLeft !== undefined && quote.send > quote.limitLeft);
  const ready = Boolean(quote) && !quoting && !overBalance && !overWallet && !overLimit && !error;
  // Estimates when the server doesn't price them: what cash-out costs them, and the government bonus.
  const cashOutCost = quote
    ? quote.cashOut || (wallet.cashOutPercent ? (quote.receive * wallet.cashOutPercent) / 100 : 0)
    : 0;
  const incentive = quote
    ? quote.incentive || (corridor.incentivePercent ? (quote.receive * corridor.incentivePercent) / 100 : 0)
    : 0;
  const recipientLabel =
    draft.recipientName || (wallet.address === 'upi' ? draft.address : maskNumber(draft.address, corridor.dialCode));

  const switchSide = (next: Side) => {
    if (next === side) return;
    const carried = quote ? (next === 'send' ? quote.send : quote.receive) : 0;
    setSide(next);
    setText(carried > 0 ? String(Number(carried.toFixed(2))) : '');
  };

  const handleContinue = () => {
    if (!ready || !quote) return;
    navigation.navigate('MfsReviewScreen', { draft, source, quote, coverCashOut, cashOutCost, incentive });
  };

  const box = (which: Side, code: string, shown: string, label: string) => (
    <Pressable
      style={[styles.box, side === which && styles.boxOn]}
      onPress={() => switchSide(which)}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${shown || 0} ${code}`}
    >
      <View style={styles.flex}>
        <Text style={styles.boxLabel}>{label}</Text>
        <Text style={[styles.boxAmount, !shown && styles.placeholder]} numberOfLines={1} adjustsFontSizeToFit>
          {shown || '0'}
        </Text>
      </View>
      <View style={styles.code}>
        <Text style={styles.codeFlag}>{which === 'receive' ? corridor.flag : flagForCurrency(code)}</Text>
        <Text style={styles.codeText}>{code}</Text>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <TransferSteps step={3} />
        <View style={styles.to}>
          <ProviderMark name={wallet.name} color={wallet.color} size={24} />
          <Text style={styles.toText} numberOfLines={1}>
            {recipientLabel} · {wallet.name}
          </Text>
        </View>

        {catalog.balances.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sources}>
            {catalog.balances.map((row) => {
              const on = row.currency === source;
              return (
                <Pressable
                  key={row.currency}
                  style={[styles.source, on && styles.sourceOn, row.amount <= 0 && !on && styles.sourceEmpty]}
                  onPress={() => setSource(row.currency)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={styles.sourceFlag}>{flagForCurrency(row.currency)}</Text>
                  <View>
                    <Text style={[styles.sourceCode, on && styles.sourceCodeOn]}>{row.currency}</Text>
                    <Text style={styles.sourceAmount}>{money(row.amount, row.currency)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {box('send', source, sendShown, 'You send')}

        <View style={styles.ledger}>
          <View style={styles.ledgerLine} />
          <View style={styles.step}>
            <View style={styles.stepDot} />
            <Text style={styles.stepLabel}>Our fee</Text>
            <Text style={styles.stepValue}>
              {quoting ? '…' : quote ? (quote.fee > 0 ? `− ${money(quote.fee, source)}` : 'Free') : '—'}
            </Text>
          </View>
          {source !== payout ? (
            <View style={styles.step}>
              <View style={styles.stepDot} />
              <Text style={styles.stepLabel}>Rate</Text>
              {quoting ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={styles.stepValue}>
                  {quote ? `× ${quote.rate.toFixed(quote.rate >= 10 ? 2 : 4)}` : '—'}
                </Text>
              )}
              {secondsLeft !== null && !quoting ? (
                <View style={styles.timer}>
                  <AppIcon name="clock" size={11} color={colors.primary} />
                  <Text style={styles.timerText}>{secondsLeft}s</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={styles.step}>
            <View style={styles.stepDot} />
            <Text style={styles.stepLabel}>Arrives</Text>
            <Text style={styles.stepValue}>In seconds · {wallet.name}</Text>
          </View>
        </View>

        {box('receive', payout, receiveShown, 'They get')}

        {incentive > 0 ? (
          <View style={styles.bonus}>
            <AppIcon name="giftCard" size={15} color={colors.success} weight="fill" />
            <Text style={styles.bonusText}>
              + about {money(incentive, payout)} {corridor.name} government incentive, paid to them on top
            </Text>
          </View>
        ) : null}

        {wallet.cashOutPercent ? (
          <View style={styles.option}>
            <View style={styles.flex}>
              <Text style={styles.optionTitle}>Cover their cash-out fee</Text>
              <Text style={styles.optionMeta}>
                {wallet.name} charges about {wallet.cashOutPercent}% to take cash out
                {quote && cashOutCost ? ` (≈ ${money(cashOutCost, payout)})` : ''}. We’ll add it, so they keep the full
                amount.
              </Text>
            </View>
            <Switch
              value={coverCashOut}
              onValueChange={setCoverCashOut}
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.white}
              accessibilityLabel="Cover their cash-out fee"
            />
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {overBalance ? (
          <Text style={styles.error}>
            That’s more than your {money(balance ?? 0, source)} {source} balance.
          </Text>
        ) : null}
        {overWallet && wallet.maxPerTransfer ? (
          <Text style={styles.error}>
            {wallet.name} accepts up to {money(wallet.maxPerTransfer, payout)} per transfer.
          </Text>
        ) : null}
        {overLimit && quote?.limitLeft !== undefined ? (
          <Text style={styles.error}>You can send up to {money(quote.limitLeft, source)} more today.</Text>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton
          label={ready && quote ? `Continue · You pay ${money(quote.total, source)}` : 'Continue'}
          onPress={handleContinue}
          disabled={!ready}
        />
        <View style={styles.keypad}>
          <AmountKeypad onKey={(key) => setText((previous) => applyAmountKey(previous, key, 9))} />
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
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    to: {
      marginBottom: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    toText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    sources: {
      gap: spacing.s,
      paddingBottom: spacing.s + 4,
    },
    source: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    sourceOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    sourceEmpty: {
      opacity: 0.5,
    },
    sourceFlag: {
      fontSize: 20,
    },
    sourceCode: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    sourceCodeOn: {
      color: colors.text,
    },
    sourceAmount: {
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    boxOn: {
      borderColor: colors.primary,
    },
    boxLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    boxAmount: {
      marginTop: 2,
      fontSize: 28,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    placeholder: {
      color: colors.muted,
    },
    code: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 2,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceAlt,
    },
    codeFlag: {
      fontSize: 18,
    },
    codeText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    ledger: {
      marginLeft: spacing.m + 4,
      paddingVertical: spacing.s,
    },
    ledgerLine: {
      position: 'absolute',
      left: 3,
      top: 0,
      bottom: 0,
      width: 2,
      backgroundColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      minHeight: 26,
    },
    stepDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    stepLabel: {
      width: 64,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepValue: {
      flexShrink: 1,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    timerText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    bonus: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s + 4,
      paddingVertical: spacing.s,
      borderRadius: radius.m,
      backgroundColor: 'rgba(21,128,61,0.10)',
    },
    bonusText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    option: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    optionTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    optionMeta: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    error: {
      marginTop: spacing.s,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.m,
    },
    keypad: {
      marginTop: spacing.m,
    },
  });
