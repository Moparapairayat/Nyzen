import React, { useRef, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { PinSheet, ServicePage } from '../../../ui';
import { bankTransferApi } from '../api';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { launchTransactionProcessing } from '../../system/transactionProcessing';
import { flagForCurrency } from '../../accounts/accountKit';
import type { BankQuote } from './BankTransferAmountScreen';
import { type BankDraft, accountNumberOf } from '../bankTransferCatalog';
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
import { OTHER_CORRIDOR, type Rail, arrivalLabel, corridorFor, groupIban } from '../corridors';
import { refreshMoneyData } from '../../../lib/api/queryClient';

/** Send to a bank, step 4: everything once more, a word of caution for new recipients, then the PIN. */
export function BankTransferReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const draft = route.params?.draft as BankDraft;
  const rail = route.params?.rail as Rail;
  const quote = route.params?.quote as BankQuote;
  const source = String(route.params?.source ?? 'USD').toUpperCase();
  const corridor = corridorFor(draft?.country) ?? OTHER_CORRIDOR;
  const payout = String(draft?.currency ?? source).toUpperCase();
  const accountNumber = accountNumberOf(draft?.fields ?? {});
  const [pinOpen, setPinOpen] = useState(false);
  const idempotencyKey = useRef(`bank-transfer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const money = (value: number, code: string) => formatMoney(value, code);
  const firstTime = !draft?.savedId;
  const bankName = draft?.bankName ?? draft?.fields?.bank_name ?? '';

  // Easier to read back: IBANs in groups of four.
  const accountShown = draft?.fields?.iban ? groupIban(accountNumber) : accountNumber;
  const lines: TicketLine[] = [
    ...(source !== payout
      ? [{ label: 'Rate', value: `1 ${source} = ${rateText(quote?.rate ?? 1)} ${payout}` }]
      : []),
    { label: 'Our fee', value: (quote?.fee ?? 0) > 0 ? money(quote.fee, source) : 'Free' },
    { label: 'Arrives', value: `${arrivalLabel(rail?.days ?? 1)} · ${rail?.label}` },
  ];
  const extras = [
    draft?.purpose ? `For ${draft.purpose.toLowerCase()}` : '',
    draft?.reference ? `Ref “${draft.reference}”` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const send = (pin: string) => {
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: `Sending to ${corridor.name === 'Another country' ? 'the bank' : corridor.name}`,
      subtitle: `Sending ${money(quote.receive, payout)} to ${draft.accountName}.`,
      accent: colors.primary,
      icon: 'bankAccount',
      summary: { amount: money(quote.receive, payout), name: draft.accountName },
      steps: [
        'Securing the transfer',
        source !== payout ? 'Locking your rate' : 'Checking the account',
        'Sending to the bank',
      ],
      minDurationMs: 1800,
      execute: async () => {
        const response = await bankTransferApi.createBankTransfer(
          {
            quote_id: quote.id,
            country_code: draft.country,
            bank_name: bankName || undefined,
            account_name: draft.accountName,
            account_number: accountNumber,
            routing_number: draft.fields.routing_number ?? draft.fields.sort_code ?? draft.fields.bsb,
            swift_code: draft.fields.swift_code,
            recipient_type: draft.recipientType,
            details: draft.fields,
            // The amount they get, as priced on the amount step.
            amount: Number(quote.receive.toFixed(2)),
            amount_side: 'receive',
            currency: source,
            payout_currency: payout,
            transfer_type: rail.code,
            rail: rail.code,
            purpose: draft.purpose,
            reference: draft.reference,
            note: draft.note,
            pin,
            save_beneficiary: Boolean(draft.save),
            beneficiary_nickname: draft.nickname,
          },
          idempotencyKey.current,
        );
        const transfer = response?.transfer ?? {};
        const newBalance = response?.wallet?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        if (draft.save) {
          queryClient.invalidateQueries({ queryKey: ['bank-transfer-beneficiaries'] }).catch(() => undefined);
        }
        refreshMoneyData(queryClient);
        return {
          nextScreen: 'BankTransferSuccessScreen',
          nextParams: {
            country: draft.country,
            bankName: transfer.bank_name ?? bankName,
            accountName: transfer.account_name ?? draft.accountName,
            accountNumber: transfer.masked_account_number ?? transfer.account_number ?? accountNumber,
            amount: Number(transfer.recipient_gets ?? transfer.payout_amount ?? quote.receive),
            payoutCurrency: String(transfer.payout_currency ?? payout),
            walletDebitAmount: Number(transfer.source_total_debit ?? transfer.total_amount ?? quote.total),
            walletDebitCurrency: source,
            charge: Number(transfer.fee ?? quote.fee),
            speedLabel: rail.label,
            reference: transfer.reference ?? '',
            status: transfer.status ?? 'PENDING',
            statusText: transfer.status_text ?? 'In review',
            created_at: transfer.created_at ?? new Date().toISOString(),
            timeline: transfer.timeline ?? [],
            note: transfer.note ?? draft.note,
            new_balance: newBalance,
            settlementEta: `Arrives ${arrivalLabel(rail.days)}`,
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
        <ConfirmFooter
          label={`Slide to send ${money(quote?.total ?? 0, source)}`}
          disabled={!quote}
          onConfirm={() => setPinOpen(true)}
        />
      }
    >
      <TransferSteps step={3} />

      <TransferTicket
        send={{ flag: flagForCurrency(source), amount: money(quote?.total ?? 0, source) }}
        receive={{ flag: corridor.flag, amount: money(quote?.receive ?? 0, payout) }}
        recipient={
          <TicketRecipient
            name={draft?.accountName}
            account={accountShown}
            meta={
              [bankName, corridor.name === 'Another country' ? 'Abroad' : corridor.name].filter(Boolean).join(' · ') +
              (extras ? `\n${extras}` : '')
            }
          />
        }
        lines={lines}
      />

      {firstTime ? (
        <NewRecipientCaution title="New recipient.">
          Check the details with them yourself. If someone is rushing you, stop.
        </NewRecipientCaution>
      ) : null}

      <ReviewFootnote
        notes={[
          source !== payout && quote?.expiresAt ? 'Your rate is held while you confirm.' : '',
          rail?.swift ? 'Banks on the SWIFT route may take a fee.' : '',
          'You can track it, and cancel while it’s being checked.',
        ]}
      />

      <PinSheet
        visible={pinOpen}
        title="Confirm transfer"
        summary={`${money(quote?.receive ?? 0, payout)} → ${draft?.accountName}`}
        icon="bankAccount"
        onClose={() => setPinOpen(false)}
        onSubmit={send}
      />
    </ServicePage>
  );
}
