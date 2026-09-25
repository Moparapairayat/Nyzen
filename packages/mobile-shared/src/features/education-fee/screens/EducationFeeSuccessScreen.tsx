import React from 'react';
import { useRoute } from '@react-navigation/native';
import { buildSuccessDetails } from '../../../ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { ServiceSuccessView } from '../../system/components/ServiceSuccessView';
import { maskStudentId } from '../educationCatalog';

/** Education fees, done: sent to the institution, where it stands, and a receipt. */
export function EducationFeeSuccessScreen() {
  const route = useRoute<any>();
  const params = route.params ?? {};
  const payoutCurrency = String(params.payoutCurrency ?? 'BDT').toUpperCase() || 'BDT';
  const debitCurrency = String(params.walletDebitCurrency ?? getActiveCurrency()).toUpperCase();
  const amount = Number(params.amount ?? 0);
  const debit = Number(params.walletDebitAmount ?? amount);
  const charge = Number(params.charge ?? 0);
  const reference = String(params.reference ?? '').trim();
  const institutionName = String(params.institutionName ?? 'the institution');
  const studentId = String(params.studentId ?? '');

  const receipt = buildSuccessDetails(
    {
      ...params,
      amount: formatCurrencyAmount(debit, debitCurrency as any),
      charge: formatCurrencyAmount(charge, debitCurrency as any),
      total_amount: formatCurrencyAmount(debit, debitCurrency as any),
      final_amount: formatCurrencyAmount(amount, payoutCurrency as any),
      reference,
      account: studentId,
      method: institutionName,
      transactionType: 'Education fee',
      status: params.statusText ?? 'Processing',
      created_at: params.created_at,
      note: params.academicSession ? `Session: ${params.academicSession}` : undefined,
    },
    debitCurrency,
    [
      { label: 'Fee for', value: String(params.feeType ?? 'Tuition') },
      { label: 'Fee amount', value: formatCurrencyAmount(amount, payoutCurrency as any) },
      { label: 'Paid from wallet', value: formatCurrencyAmount(debit, debitCurrency as any) },
      ...(params.studentName ? [{ label: 'Student', value: String(params.studentName) }] : []),
      ...(params.program ? [{ label: 'Program', value: String(params.program) }] : []),
    ],
  );

  const rows = [
    { label: 'Student', value: String(params.studentName ?? '') || studentId },
    { label: 'Fee for', value: String(params.feeType ?? 'Tuition') },
    { label: 'Paid from', value: `${debitCurrency} balance · ${formatCurrencyAmount(debit, debitCurrency as any)}` },
    { label: 'Service fee', value: formatCurrencyAmount(charge, debitCurrency as any), free: charge <= 0 },
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
  ];

  return (
    <ServiceSuccessView
      done={/complet|success|paid/i.test(String(params.status ?? ''))}
      doneTitle="Fee paid"
      sentTitle="Fee sent"
      sentIcon="education"
      amount={formatCurrencyAmount(amount, payoutCurrency as any)}
      mark={{ name: institutionName, color: params.institutionColor }}
      to={`${institutionName}${studentId ? ` · ${maskStudentId(studentId)}` : ''}`}
      pendingNote={`${String(params.settlementEta ?? 'Usually with the institution within a few hours')}. We'll let you know when ${institutionName} confirms it.`}
      timeline={params.timeline}
      rows={rows}
      receipt={receipt}
      receiptTitle="Education fee receipt"
      filePrefix="nyzen-education"
      reference={reference}
      again={{ label: 'Pay another fee', screen: 'EducationFeeScreen' }}
      refresh={[['education-fee-catalog']]}
    />
  );
}
