import React, { useRef, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { PinSheet, ProviderMark, ServicePage } from '../../../ui';
import { mfsApi } from '../api';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { launchTransactionProcessing } from '../../system/transactionProcessing';
import { flagForCurrency } from '../../accounts/accountKit';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import {
  ConfirmFooter,
  NewRecipientCaution,
  ReviewFootnote,
  TicketRecipient,
  TransferTicket,
  type TicketLine,
} from '../../cross-border/components/ReviewParts';
import { rateText } from '../../cross-border/quote';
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

  const lines: TicketLine[] = [
    ...(source !== payout ? [{ label: 'Rate', value: `1 ${source} = ${rateText(quote?.rate ?? 1)} ${payout}` }] : []),
    { label: 'Our fee', value: (quote?.fee ?? 0) > 0 ? money(quote.fee, source) : 'Free' },
    ...(coverCashOut && cashOutCost ? [{ label: 'Cash-out fee', value: `covered · ${money(cashOutCost, payout)}` }] : []),
    ...(incentive > 0 ? [{ label: 'Govt incentive', value: `+ ${money(incentive, payout)}`, good: true }] : []),
    { label: 'Arrives', value: `Usually within 30 min · ${wallet?.name}` },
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
        const response = await mfsApi.createMfs(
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
      footer={<ConfirmFooter label={`Slide to send ${money(quote.total, source)}`} onConfirm={() => setPinOpen(true)} />}
    >
      <TransferSteps step={4} />

      <TransferTicket
        send={{ flag: flagForCurrency(source), amount: money(quote.total, source) }}
        receive={{ flag: corridor.flag, amount: money(quote.receive, payout) }}
        recipient={
          <TicketRecipient
            mark={<ProviderMark name={wallet.name} color={wallet.color} size={40} />}
            name={String(name)}
            account={`${addressShown} · ${wallet.name}`}
            verifiedName={draft.verifiedName}
            meta={draft.purpose ? `For ${draft.purpose.toLowerCase()}` : undefined}
          />
        }
        lines={lines}
      />

      {firstTime ? (
        <NewRecipientCaution title="New number.">
          You can cancel until we start sending it; after that it can’t be pulled back. Check the {upi ? 'UPI ID' : 'number'} with them.
        </NewRecipientCaution>
      ) : null}

      <ReviewFootnote
        notes={[
          source !== payout && quote.expiresAt ? 'Your rate is held while you confirm.' : '',
          draft.notifySms ? 'We’ll text them when it arrives.' : '',
          'If the wallet can’t take it, the money comes straight back to you.',
        ]}
      />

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
