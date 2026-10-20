import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PageHeader, fonts, spacing } from '../../../ui';
import { bankTransferApi } from '../api';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { flagForCurrency } from '../../accounts/accountKit';
import { type BankDraft, accountNumberOf, maskAccount, useBankTransferCatalog } from '../bankTransferCatalog';
import { type Rail, arrivalLabel, corridorFor } from '../corridors';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import {
  AmountBox,
  AmountError,
  AmountFooter,
  QuoteLedger,
  SourcePicker,
} from '../../cross-border/components/AmountParts';
import {
  type AmountSide,
  type TransferQuote,
  groupDigits,
  useSourceBalance,
  useTransferQuote,
} from '../../cross-border/quote';

export type BankQuote = TransferQuote;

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

  const { source, setSource, balance } = useSourceBalance(catalog.balances, getActiveCurrency());
  const [side, setSide] = useState<AmountSide>('receive');
  const [text, setText] = useState('');
  const typed = Number(text) || 0;

  const { quote, quoting, error, secondsLeft } = useTransferQuote(
    typed,
    side,
    () =>
      bankTransferApi.getBankTransferPreview({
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
      }),
    [source, payout],
  );

  const money = (value: number, code: string) => formatMoney(value, code);
  // The side being typed shows exactly what was typed; the worked-out side reads like money.
  const sendShown = side === 'send' ? groupDigits(text) : quote ? groupDigits(quote.send.toFixed(2)) : '';
  const receiveShown = side === 'receive' ? groupDigits(text) : quote ? groupDigits(quote.receive.toFixed(2)) : '';
  const overBalance = Boolean(quote && balance !== undefined && quote.total > balance + 0.00001);
  const overLimit = Boolean(quote && quote.limitLeft !== undefined && quote.send > quote.limitLeft);
  const ready = Boolean(quote) && !quoting && !overBalance && !overLimit && !error;

  const switchSide = (next: AmountSide) => {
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

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <TransferSteps step={2} />
        <Text style={styles.to} numberOfLines={1}>
          To {draft?.accountName} · {maskAccount(accountNumberOf(draft?.fields ?? {}))} · {rail?.label}
        </Text>

        <SourcePicker balances={catalog.balances} source={source} onChange={setSource} />

        <AmountBox
          label="You send"
          shown={sendShown}
          code={source}
          flag={flagForCurrency(source)}
          active={side === 'send'}
          onPress={() => switchSide('send')}
        />
        <QuoteLedger
          quote={quote}
          quoting={quoting}
          source={source}
          payout={payout}
          secondsLeft={secondsLeft}
          arrives={rail ? `${arrivalLabel(rail.days)} · ${rail.label}` : '—'}
        />
        <AmountBox
          label="They get"
          shown={receiveShown}
          code={payout}
          flag={corridor ? corridor.flag : flagForCurrency(payout)}
          active={side === 'receive'}
          onPress={() => switchSide('receive')}
        />

        {error ? <AmountError>{error}</AmountError> : null}
        {overBalance ? (
          <AmountError>
            That’s more than your {money(balance ?? 0, source)} {source} balance.
          </AmountError>
        ) : null}
        {overLimit && quote?.limitLeft !== undefined ? (
          <AmountError>You can send up to {money(quote.limitLeft, source)} more today.</AmountError>
        ) : null}
        {rail?.swift && quote ? (
          <Text style={styles.swiftNote}>
            Banks along the SWIFT route may take a fee, so they could get a little less.
          </Text>
        ) : null}
      </ScrollView>

      <AmountFooter quote={quote} source={source} ready={ready} onContinue={handleContinue} onText={setText} />
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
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
    swiftNote: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
