import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { PageHeader, ProviderMark, fonts, radius, spacing } from '../../../ui';
import { mfsApi } from '../api';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { flagForCurrency } from '../../accounts/accountKit';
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
import { type MfsDraft, useMfsCatalog } from '../mfsCatalog';
import { maskNumber, walletCorridorFor } from '../mfsCorridors';

export type MfsQuote = TransferQuote;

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

  const { source, setSource, balance } = useSourceBalance(catalog.balances, getActiveCurrency());
  const [side, setSide] = useState<AmountSide>('receive');
  const [text, setText] = useState('');
  const [coverCashOut, setCoverCashOut] = useState(false);
  const typed = Number(text) || 0;

  const { quote, quoting, error, secondsLeft } = useTransferQuote(
    typed,
    side,
    () =>
      mfsApi.getMfsPreview({
        provider_id: wallet?.id,
        provider_name: wallet?.name,
        service_type: 'Send',
        wallet_type: 'Personal',
        account_number: draft.address,
        recipient_name: draft.recipientName,
        purpose: draft.purpose ?? 'Personal',
        amount: typed,
        currency: source,
        country: corridor?.country,
        payout_currency: payout,
        amount_side: side,
        cover_cash_out: coverCashOut,
      }),
    [source, coverCashOut],
    Boolean(corridor && wallet),
  );

  if (!corridor || !wallet) return null;

  const money = (value: number, code: string) => formatMoney(value, code);
  const sendShown = side === 'send' ? groupDigits(text) : quote ? groupDigits(quote.send.toFixed(2)) : '';
  const receiveShown = side === 'receive' ? groupDigits(text) : quote ? groupDigits(quote.receive.toFixed(2)) : '';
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

  const switchSide = (next: AmountSide) => {
    if (next === side) return;
    const carried = quote ? (next === 'send' ? quote.send : quote.receive) : 0;
    setSide(next);
    setText(carried > 0 ? String(Number(carried.toFixed(2))) : '');
  };

  const handleContinue = () => {
    if (!ready || !quote) return;
    navigation.navigate('MfsReviewScreen', { draft, source, quote, coverCashOut, cashOutCost, incentive });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Amount" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <TransferSteps step={2} />
        <View style={styles.to}>
          <ProviderMark name={wallet.name} color={wallet.color} size={24} />
          <Text style={styles.toText} numberOfLines={1}>
            {recipientLabel} · {wallet.name}
          </Text>
        </View>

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
          arrives={`Usually within 30 min · ${wallet.name}`}
        />
        <AmountBox
          label="They get"
          shown={receiveShown}
          code={payout}
          flag={corridor.flag}
          active={side === 'receive'}
          onPress={() => switchSide('receive')}
        />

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

        {error ? <AmountError>{error}</AmountError> : null}
        {overBalance ? (
          <AmountError>
            That’s more than your {money(balance ?? 0, source)} {source} balance.
          </AmountError>
        ) : null}
        {overWallet && wallet.maxPerTransfer ? (
          <AmountError>
            {wallet.name} accepts up to {money(wallet.maxPerTransfer, payout)} per transfer.
          </AmountError>
        ) : null}
        {overLimit && quote?.limitLeft !== undefined ? (
          <AmountError>You can send up to {money(quote.limitLeft, source)} more today.</AmountError>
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
  });
