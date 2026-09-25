import React from 'react';
import { useRoute } from '@react-navigation/native';
import { buildSuccessDetails } from '../../../ui';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import { ServiceSuccessView } from '../../system/components/ServiceSuccessView';
import { maskAccount } from '../bankTransferCatalog';
import { corridorFor } from '../corridors';

// Shown when the server sends no steps of its own: bank transfers are checked before release.
const DEFAULT_STEPS = [
  { label: 'Sent from NyZen', description: 'Your balance was charged.', state: 'done' },
  {
    label: 'Checking the transfer',
    description: 'We check every bank transfer before it’s released.',
    state: 'active',
  },
  { label: 'With the bank', description: '', state: 'todo' },
  { label: 'In their account', description: '', state: 'todo' },
];

/** Send to a bank, done: submitted, where it stands, and a receipt. */
export function BankTransferSuccessScreen() {
  const route = useRoute<any>();
  const params = route.params ?? {};
  const payoutCurrency = String(params.payoutCurrency ?? getActiveCurrency()).toUpperCase();
  const debitCurrency = String(params.walletDebitCurrency ?? getActiveCurrency()).toUpperCase();
  const amount = Number(params.amount ?? 0);
  const debit = Number(params.walletDebitAmount ?? amount);
  const charge = Number(params.charge ?? 0);
  const reference = String(params.reference ?? '').trim();
  const corridor = corridorFor(String(params.country ?? ''));
  const bankName = String(params.bankName || corridor?.name || 'the bank');
  const accountName = String(params.accountName ?? '').trim();
  const accountNumber = String(params.accountNumber ?? '');
  const done = /complet|success|paid|settled/i.test(String(params.status ?? ''));
  const timeline =
    Array.isArray(params.timeline) && params.timeline.length ? params.timeline : done ? [] : DEFAULT_STEPS;

  const receipt = buildSuccessDetails(
    {
      ...params,
      amount: formatMoney(debit, debitCurrency),
      charge: formatMoney(charge, debitCurrency),
      total_amount: formatMoney(debit, debitCurrency),
      final_amount: formatMoney(amount, payoutCurrency),
      reference,
      account: accountNumber,
      method: `${bankName} · ${String(params.speedLabel ?? 'Standard')}`,
      transactionType: 'Bank transfer',
      status: params.statusText ?? 'Pending review',
      created_at: params.created_at,
      note: params.note || undefined,
    },
    debitCurrency,
    [
      { label: 'Bank', value: bankName },
      { label: 'They get', value: formatMoney(amount, payoutCurrency) },
      { label: 'Paid from wallet', value: formatMoney(debit, debitCurrency) },
      ...(accountName ? [{ label: 'Account holder', value: accountName }] : []),
    ],
  );

  const rows = [
    { label: 'To', value: accountName ? `${accountName} · ${maskAccount(accountNumber)}` : accountNumber },
    { label: 'Speed', value: String(params.speedLabel ?? 'Standard') },
    { label: 'Paid from', value: `${debitCurrency} balance · ${formatMoney(debit, debitCurrency)}` },
    { label: 'Fee', value: formatMoney(charge, debitCurrency), free: charge <= 0 },
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
  ];

  return (
    <ServiceSuccessView
      done={done}
      doneTitle="Money sent"
      sentTitle="Transfer submitted"
      sentIcon="bankAccount"
      amount={formatMoney(amount, payoutCurrency)}
      mark={{ name: bankName }}
      to={`${corridor ? `${corridor.flag} ` : ''}${accountName || bankName} · ${maskAccount(accountNumber)}`}
      pendingNote={`${String(params.settlementEta ?? 'Arrives soon')} once it’s checked. We'll let you know when it lands.`}
      timeline={timeline}
      rows={rows}
      receipt={receipt}
      receiptTitle="Bank transfer receipt"
      filePrefix="nyzen-bank-transfer"
      reference={reference}
      again={{ label: 'Send another transfer', screen: 'BankTransferScreen' }}
      track={
        reference
          ? { label: 'Track transfer', screen: 'BankTransferTransactionDetailsScreen', params: { reference } }
          : undefined
      }
      refresh={[['bank-transfer-create'], ['bank-transfer-beneficiaries']]}
    />
  );
}
