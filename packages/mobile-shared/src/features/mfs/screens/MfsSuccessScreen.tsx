import React from 'react';
import { useRoute } from '@react-navigation/native';
import { buildSuccessDetails } from '../../../ui';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import { ServiceSuccessView } from '../../system/components/ServiceSuccessView';
import { walletCorridorFor } from '../mfsCorridors';

/** Send to a mobile wallet, done: on its way to the wallet, where it stands, and a receipt. */
export function MfsSuccessScreen() {
  const route = useRoute<any>();
  const params = route.params ?? {};
  const payoutCurrency = String(params.payoutCurrency ?? 'BDT').toUpperCase() || 'BDT';
  const debitCurrency = String(params.walletDebitCurrency ?? getActiveCurrency()).toUpperCase();
  const amount = Number(params.amount ?? 0);
  const debit = Number(params.walletDebitAmount ?? amount);
  const charge = Number(params.charge ?? 0);
  const reference = String(params.reference ?? '').trim();
  const providerName = String(params.providerName ?? 'the wallet');
  const accountNumber = String(params.accountNumber ?? '');
  const recipientName = String(params.recipientName ?? '').trim();
  const corridor = walletCorridorFor(String(params.country ?? ''));
  const done = /complet|success|paid/i.test(String(params.status ?? ''));

  const receipt = buildSuccessDetails(
    {
      ...params,
      amount: formatMoney(debit, debitCurrency),
      charge: formatMoney(charge, debitCurrency),
      total_amount: formatMoney(debit, debitCurrency),
      final_amount: formatMoney(amount, payoutCurrency),
      reference,
      account: accountNumber,
      method: providerName,
      transactionType: 'Mobile wallet transfer',
      status: params.statusText ?? 'Processing',
      created_at: params.created_at,
      note: params.purpose ? `For: ${params.purpose}` : undefined,
    },
    debitCurrency,
    [
      { label: 'Wallet', value: `${providerName}${corridor ? ` · ${corridor.name}` : ''}` },
      { label: 'They get', value: formatMoney(amount, payoutCurrency) },
      { label: 'Paid from wallet', value: formatMoney(debit, debitCurrency) },
      ...(recipientName ? [{ label: 'Name', value: recipientName }] : []),
    ],
  );

  const rows = [
    { label: 'Sent to', value: `${accountNumber} · ${providerName}` },
    ...(params.purpose ? [{ label: 'For', value: String(params.purpose) }] : []),
    { label: 'Paid from', value: `${debitCurrency} balance · ${formatMoney(debit, debitCurrency)}` },
    { label: 'Fee', value: formatMoney(charge, debitCurrency), free: charge <= 0 },
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
  ];

  return (
    <ServiceSuccessView
      done={done}
      doneTitle="Money sent"
      sentTitle="On its way"
      sentIcon="send"
      amount={formatMoney(amount, payoutCurrency)}
      mark={{ name: providerName, color: params.providerColor }}
      to={`${corridor ? `${corridor.flag} ` : ''}${recipientName || accountNumber} · ${providerName}`}
      pendingNote={`${String(params.settlementEta ?? 'Usually arrives in seconds')}. We'll let you know when ${providerName} confirms it.`}
      timeline={params.timeline}
      rows={rows}
      receipt={receipt}
      receiptTitle="Mobile wallet transfer receipt"
      filePrefix="nyzen-mfs"
      reference={reference}
      again={{ label: 'Send to another wallet', screen: 'MfsScreen' }}
      track={reference ? { label: 'Track transfer', screen: 'MfsTrackScreen', params: { reference } } : undefined}
      refresh={[['mfs-catalog']]}
    />
  );
}
