import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { PinSheet, ProviderMark, ServicePage, fonts, radius, spacing } from '../../../ui';
import { userService } from '../../../lib/api/user';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { launchTransactionProcessing } from '../../system/transactionProcessing';
import { SlideToConfirm } from '../../send-money/screens/SendMoneyReviewScreen';
import { flagForCurrency } from '../../accounts/accountKit';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import type { MfsQuote } from './MfsAmountScreen';
import { type MfsDraft, useMfsCatalog } from '../mfsCatalog';
import { fullNumber, walletCorridorFor } from '../mfsCorridors';

/** Send to a mobile wallet, step 4: the whole transfer on one ticket, a caution for new numbers, then the PIN. */
export function MfsReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const catalog = useMfsCatalog();
  const draft = route.params?.draft as MfsDraft;
  const quote = route.params?.quote as MfsQuote;
  const source = String(route.params?.source ?? 'USD').toUpperCase();
  const coverCashOut = Boolean(route.params?.coverCashOut);
  const cashOutCost = Number(route.params?.cashOutCost ?? 0);
  const incentive = Number(route.params?.incentive ?? 0);
  const corridor = walletCorridorFor(draft?.country);
  const wallet = corridor?.wallets.find((item) => item.id === draft?.walletId);
  const payout = corridor?.currency ?? source;
  const [pinOpen, setPinOpen] = useState(false);
  const idempotencyKey = useRef(`mfs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const money = (value: number, code: string) => formatMoney(value, code);
  const upi = wallet?.address === 'upi';
  const addressShown = upi || !corridor ? draft?.address : fullNumber(draft.address, corridor.dialCode);
  const name = draft?.recipientName || draft?.verifiedName || addressShown;
  const firstTime = !catalog.recipients.some(
    (item) => item.walletId === draft?.walletId && item.address === draft?.address,
  );

  const rate = quote?.rate ?? 1;
  const lines: Array<[string, string]> = [
    ...(source !== payout
      ? ([['Rate', `1 ${source} = ${rate.toFixed(rate >= 10 ? 2 : 4)} ${payout}`]] as Array<[string, string]>)
      : []),
    ['Our fee', (quote?.fee ?? 0) > 0 ? money(quote.fee, source) : 'Free'],
    ...(coverCashOut && cashOutCost
      ? ([['Cash-out fee', `covered · ${money(cashOutCost, payout)}`]] as Array<[string, string]>)
      : []),
    ...(incentive > 0 ? ([['Govt incentive', `+ ${money(incentive, payout)}`]] as Array<[string, string]>) : []),
    ['Arrives', `In seconds · ${wallet?.name}`],
  ];

  const send = (pin: string) => {
    if (!corridor || !wallet) return;
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: `Sending to ${wallet.name}`,
      subtitle: `Sending ${money(quote.receive, payout)} to ${name}.`,
      accent: colors.primary,
      icon: 'send',
      summary: { amount: money(quote.receive, payout), name: String(name) },
      steps: [
        'Securing the transfer',
        source !== payout ? 'Locking your rate' : 'Checking the wallet',
        `Sending to ${wallet.name}`,
      ],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.createMfs(
          {
            quote_id: quote.id,
            country: corridor.country,
            provider_id: wallet.id,
            provider_name: wallet.name,
            service_type: 'Send',
            wallet_type: 'Personal',
            account_number: upi ? draft.address : `+${corridor.dialCode}${draft.address}`,
            recipient_name: draft.recipientName || draft.verifiedName,
            purpose: draft.purpose ?? 'Personal',
            // What they get, as priced on the amount step.
            amount: Number(quote.receive.toFixed(2)),
            amount_side: 'receive',
            currency: source,
            payout_currency: payout,
            cover_cash_out: coverCashOut,
            notify_sms: Boolean(draft.notifySms),
            pin,
            note: `${wallet.name} transfer`,
          },
          idempotencyKey.current,
        );
        const newBalance = Number(response?.new_balance);
        if (!Number.isNaN(newBalance) && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        queryClient.invalidateQueries({ queryKey: ['mfs-catalog'] }).catch(() => undefined);
        queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }).catch(() => undefined);
        const mfs = response?.mfs ?? {};
        const transaction = response?.transaction ?? {};
        return {
          nextScreen: 'MfsSuccessScreen',
          nextParams: {
            providerName: wallet.name,
            providerColor: wallet.color,
            country: corridor.country,
            accountNumber: addressShown,
            recipientName: name,
            purpose: draft.purpose,
            amount: Number(mfs.amount ?? quote.receive),
            payoutCurrency: payout,
            walletDebitAmount: Number(mfs.wallet_debit_amount ?? quote.total),
            walletDebitCurrency: source,
            charge: Number(mfs.charge ?? quote.fee),
            status: mfs.status ?? transaction.status ?? 'PROCESSING',
            statusText: mfs.status_text ?? transaction.status_text ?? 'Processing',
            created_at: mfs.created_at ?? transaction.created_at ?? new Date().toISOString(),
            reference: transaction.reference ?? transaction.trx ?? mfs.reference ?? mfs.mfs_id,
            timeline: mfs.timeline ?? transaction.timeline ?? [],
            new_balance: response?.new_balance,
            settlementEta: 'Usually arrives in seconds',
          },
        };
      },
    });
  };

  if (!corridor || !wallet || !quote) return null;

  return (
    <ServicePage
      title="Review"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <View>
          <SlideToConfirm
            label={`Slide to send ${money(quote.total, source)}`}
            colors={colors}
            onComplete={() => setPinOpen(true)}
          />
          <View style={styles.secure}>
            <AppIcon name="lock" size={12} color={colors.muted} weight="fill" />
            <Text style={styles.secureText}>Protected by your PIN</Text>
          </View>
        </View>
      }
    >
      <TransferSteps step={4} />

      <View style={styles.ticket}>
        <View style={styles.legs}>
          <View style={styles.leg}>
            <Text style={styles.legFlag}>{flagForCurrency(source)}</Text>
            <Text style={styles.legLabel}>You send</Text>
            <Text style={styles.legAmount} numberOfLines={1} adjustsFontSizeToFit>
              {money(quote.total, source)}
            </Text>
          </View>
          <View style={styles.arrow}>
            <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
          </View>
          <View style={[styles.leg, styles.legEnd]}>
            <Text style={styles.legFlag}>{corridor.flag}</Text>
            <Text style={styles.legLabel}>They get</Text>
            <Text style={[styles.legAmount, styles.legAmountTo]} numberOfLines={1} adjustsFontSizeToFit>
              {money(quote.receive, payout)}
            </Text>
          </View>
        </View>

        <View style={styles.cut} />

        <View style={styles.who}>
          <ProviderMark name={wallet.name} color={wallet.color} size={40} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.account} selectable>
              {addressShown} · {wallet.name}
            </Text>
            {draft.verifiedName ? <Text style={styles.verified}>✓ Registered to {draft.verifiedName}</Text> : null}
          </View>
        </View>
        {draft.purpose ? <Text style={styles.meta}>For {draft.purpose.toLowerCase()}</Text> : null}

        <View style={styles.cut} />

        {lines.map(([label, value]) => (
          <View key={label} style={styles.line}>
            <Text style={styles.lineLabel}>{label}</Text>
            <Text style={[styles.lineValue, label === 'Govt incentive' && styles.lineGood]}>{value}</Text>
          </View>
        ))}
      </View>

      {firstTime ? (
        <View style={styles.caution}>
          <AppIcon name="shieldCheck" size={18} color={colors.warning} weight="fill" />
          <Text style={styles.cautionText}>
            <Text style={styles.cautionTitle}>New number. </Text>
            Wallet transfers land instantly and can’t be pulled back. Check the {upi ? 'UPI ID' : 'number'} with them.
          </Text>
        </View>
      ) : null}

      <Text style={styles.footnote}>
        {[
          source !== payout && quote.expiresAt ? 'Your rate is held while you confirm.' : '',
          draft.notifySms ? 'We’ll text them when it arrives.' : '',
          'If the wallet can’t take it, the money comes straight back to you.',
        ]
          .filter(Boolean)
          .join(' ')}
      </Text>

      <PinSheet
        visible={pinOpen}
        title={`Send to ${wallet.name}`}
        summary={`${money(quote.receive, payout)} → ${name}`}
        icon="send"
        onClose={() => setPinOpen(false)}
        onSubmit={send}
      />
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    ticket: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    legs: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    leg: {
      flex: 1,
    },
    legEnd: {
      alignItems: 'flex-end',
    },
    legFlag: {
      fontSize: 24,
    },
    legLabel: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    legAmount: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    legAmountTo: {
      color: colors.primary,
    },
    arrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    cut: {
      marginVertical: spacing.m - 2,
      borderTopWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    who: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    name: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    account: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    verified: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    meta: {
      marginTop: spacing.s,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: 5,
    },
    lineLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    lineValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    lineGood: {
      color: colors.success,
    },
    caution: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(251,191,36,0.14)',
    },
    cautionTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cautionText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footnote: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      paddingHorizontal: 2,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    secure: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
