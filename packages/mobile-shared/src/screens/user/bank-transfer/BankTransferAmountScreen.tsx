import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { ActionButton, AmountKeypad, PageHeader, applyAmountKey, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatMoney, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { flagForCurrency } from '../accounts/accountKit';
import { type BankDraft, accountNumberOf, maskAccount, useBankTransferCatalog } from './bankTransferCatalog';
import { type Rail, arrivalLabel, corridorFor } from './corridors';
import { TransferSteps } from './TransferSteps';

type Side = 'send' | 'receive';

/** A priced transfer: what leaves the balance, what arrives, and for how long the rate holds. */
export type BankQuote = {
  id?: string;
  send: number;
  receive: number;
  fee: number;
  total: number;
  rate: number;
  expiresAt?: number;
  fxLabel?: string;
  limitLeft?: number;
};

function readQuote(data: any, side: Side, typed: number): BankQuote | null {
  const quote = data?.quote;
  if (!quote) return null;
  const receive = Number(quote.recipient_gets ?? quote.payout_amount ?? (side === 'receive' ? typed : 0));
  const fee = Number(quote.fee ?? quote.source_fee ?? 0);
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
    expiresAt: Number.isFinite(expires) ? expires : undefined,
    fxLabel: quote.fx_label,
    limitLeft: Number.isFinite(Number(quote.limit_remaining)) ? Number(quote.limit_remaining) : undefined,
  };
}

/** Send to a bank, step 3: which balance pays, and either what you send or what they get. */
export function BankTransferAmountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const draft = route.params?.draft as BankDraft;
  const rail = route.params?.rail as Rail;
  const corridor = corridorFor(draft?.country);
  const payout = String(draft?.currency ?? 'USD').toUpperCase();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useBankTransferCatalog();

  const [source, setSource] = useState(getActiveCurrency());
  const [side, setSide] = useState<Side>('receive');
  const [text, setText] = useState('');
  const [quote, setQuote] = useState<BankQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [requote, setRequote] = useState(0);
  const request = useRef(0);

  // Start from a balance that has money in it, preferring the one on show.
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

  // Price the transfer shortly after typing stops.
  useEffect(() => {
    setError(null);
    if (typed <= 0) {
      setQuote(null);
      setQuoting(false);
      return undefined;
    }
    const id = ++request.current;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const data = await userService.getBankTransferPreview({
          country_code: draft.country,
          bank_name: draft.bankName,
          account_name: draft.accountName,
          account_number: accountNumberOf(draft.fields),
          ...draft.fields,
          currency: source,
          payout_currency: payout,
          amount: typed,
          amount_side: side,
          transfer_type: rail.code,
          rail: rail.code,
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
    // draft and rail don't change on this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, side, source, payout, requote]);

  // Count down the held rate, and fetch a fresh one when it runs out.
  useEffect(() => {
    if (!quote?.expiresAt) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote?.expiresAt]);
  const secondsLeft = quote?.expiresAt ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : null;
  useEffect(() => {
    if (secondsLeft === 0) setRequote((value) => value + 1);
  }, [secondsLeft]);

  const money = (value: number, code: string) => formatMoney(value, code);
  // The side being typed shows exactly what was typed; the worked-out side reads like money.
  const group = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const grouped = (value: string) => {
    const [whole, fraction] = value.split('.');
    return fraction !== undefined ? `${group(whole)}.${fraction}` : group(whole);
  };
  const sendShown = side === 'send' ? grouped(text) : quote ? grouped(quote.send.toFixed(2)) : '';
  const receiveShown = side === 'receive' ? grouped(text) : quote ? grouped(quote.receive.toFixed(2)) : '';
  const overBalance = Boolean(quote && balance !== undefined && quote.total > balance + 0.00001);
  const overLimit = Boolean(quote && quote.limitLeft !== undefined && quote.send > quote.limitLeft);
  const ready = Boolean(quote) && !quoting && !overBalance && !overLimit && !error;

  const switchSide = (next: Side) => {
    if (next === side) return;
    // Carry the other side's figure over, so the numbers don't jump.
    const carried = quote ? (next === 'send' ? quote.send : quote.receive) : 0;
    setSide(next);
    setText(carried > 0 ? String(Number(carried.toFixed(2))) : '');
  };

  const handleContinue = () => {
    if (!ready || !quote) return;
    navigation.navigate('BankTransferReviewScreen', { draft, rail, source, quote });
  };

  const box = (which: Side, code: string, shown: string, label: string) => {
    const active = side === which;
    return (
      <Pressable
        style={[styles.box, active && styles.boxOn]}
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
          <Text style={styles.codeFlag}>{which === 'receive' && corridor ? corridor.flag : flagForCurrency(code)}</Text>
          <Text style={styles.codeText}>{code}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <TransferSteps step={3} />
        <Text style={styles.to} numberOfLines={1}>
          To {draft?.accountName} · {maskAccount(accountNumberOf(draft?.fields ?? {}))} · {rail?.label}
        </Text>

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

        {/* How the money gets from one box to the other, one line each, always in view. */}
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
            <Text style={styles.stepValue}>{rail ? `${arrivalLabel(rail.days)} · ${rail.label}` : '—'}</Text>
          </View>
        </View>

        {box('receive', payout, receiveShown, 'They get')}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {overBalance ? (
          <Text style={styles.error}>
            That’s more than your {money(balance ?? 0, source)} {source} balance.
          </Text>
        ) : null}
        {overLimit && quote?.limitLeft !== undefined ? (
          <Text style={styles.error}>You can send up to {money(quote.limitLeft, source)} more today.</Text>
        ) : null}
        {rail?.swift && quote ? (
          <Text style={styles.swiftNote}>
            Banks along the SWIFT route may take a fee, so they could get a little less.
          </Text>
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
    error: {
      marginTop: spacing.s,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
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
    sourceEmpty: {
      opacity: 0.5,
    },
    swiftNote: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 17,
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
