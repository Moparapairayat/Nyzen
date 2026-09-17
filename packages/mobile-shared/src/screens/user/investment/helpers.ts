export type InvestmentProduct = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  riskLevel: string;
  tenureMonths: number;
  expectedApy: number;
  minAmountBdt: number;
  maxAmountBdt: number;
  payoutFrequency: string;
  payoutFrequencyLabel: string;
  platformFeePercent: number;
  capitalProtection: string;
  coolingOffHours: number;
  isEligible: boolean;
};

export type InvestmentPositionItem = {
  id: string;
  reference: string;
  title: string;
  subtitle: string;
  badge: string;
  riskLevel: string;
  status: string;
  statusText: string;
  principalBdt: number;
  walletTotalDebitAmount: number;
  walletDebitCurrency: string;
  expectedApy: number;
  payoutFrequencyLabel: string;
  totalProfitPaidBdt: number;
  estimatedProfitBdt: number;
  estimatedTotalValueBdt: number;
  remainingProfitBdt: number;
  displayPrincipalAmount: number;
  displayPrincipalCurrency: string;
  displayEstimatedTotalValue: number;
  displayEstimatedTotalValueCurrency: string;
  displayProfitPaid: number;
  displayProfitPaidCurrency: string;
  progressPercent: number;
  daysActive: number;
  canRedeem: boolean;
  canCancel: boolean;
  redeemReason?: string | null;
  redeemAvailableAt?: string | null;
  cancelReason?: string | null;
  cancelAvailableUntil?: string | null;
  coolingOffHours: number;
  minimumHoldingDays: number;
  earlyExitFeeBdt: number;
  forfeitedProfitBdt: number;
  estimatedExitPayoutBdt: number;
  estimatedExitPayoutWallet: number;
  estimatedExitPayoutWalletCurrency: string;
  redeemedAt?: string | null;
  redeemedTransactionReference?: string | null;
  cancelledAt?: string | null;
  cancelledTransactionReference?: string | null;
  cancelRefundAmount: number;
  cancelRefundCurrency: string;
  nextPayoutAt?: string | null;
  maturityAt?: string | null;
  startedAt?: string | null;
  capitalProtection?: string | null;
  note?: string | null;
  timeline: any[];
  activity?: InvestmentActivityItem[];
};

export type InvestmentActivityItem = {
  id: string;
  reference: string;
  relatedReference: string;
  investmentReference?: string | null;
  investmentTitle?: string | null;
  type: string;
  title: string;
  subtitle: string;
  status: string;
  statusText: string;
  displayAmount: number;
  displayCurrency: string;
  occurredAt?: string | null;
  occurredAtDiff?: string | null;
  bucket: 'Deposits' | 'Returns' | 'Maturity' | 'Exits' | 'Cancellations';
};

export function normalizeInvestmentProduct(row: any): InvestmentProduct {
  return {
    id: String(row?.id ?? ''),
    title: String(row?.title ?? 'Investment Product'),
    subtitle: String(row?.subtitle ?? ''),
    description: String(row?.description ?? ''),
    badge: String(row?.badge ?? ''),
    riskLevel: String(row?.risk_level ?? row?.riskLevel ?? 'Balanced'),
    tenureMonths: Number(row?.tenure_months ?? 0),
    expectedApy: Number(row?.expected_apy ?? 0),
    minAmountBdt: Number(row?.min_amount_bdt ?? 0),
    maxAmountBdt: Number(row?.max_amount_bdt ?? 0),
    payoutFrequency: String(row?.payout_frequency ?? 'maturity'),
    payoutFrequencyLabel: String(row?.payout_frequency_label ?? 'Profit paid at maturity'),
    platformFeePercent: Number(row?.platform_fee_percent ?? 0),
    capitalProtection: String(row?.capital_protection ?? ''),
    coolingOffHours: Number(row?.cooling_off_hours ?? 24),
    isEligible: Boolean(row?.is_eligible ?? true),
  };
}

export function normalizeInvestmentPosition(row: any): InvestmentPositionItem {
  return {
    id: String(row?.id ?? row?.reference ?? ''),
    reference: String(row?.reference ?? ''),
    title: String(row?.title ?? 'Investment'),
    subtitle: String(row?.subtitle ?? ''),
    badge: String(row?.badge ?? ''),
    riskLevel: String(row?.risk_level ?? 'Balanced'),
    status: String(row?.status ?? 'active'),
    statusText: String(row?.status_text ?? 'Active'),
    principalBdt: Number(row?.principal_bdt ?? 0),
    walletTotalDebitAmount: Number(row?.wallet_total_debit_amount ?? 0),
    walletDebitCurrency: String(row?.wallet_debit_currency ?? 'USD'),
    expectedApy: Number(row?.expected_apy ?? 0),
    payoutFrequencyLabel: String(row?.payout_frequency_label ?? 'Profit paid at maturity'),
    totalProfitPaidBdt: Number(row?.total_profit_paid_bdt ?? 0),
    estimatedProfitBdt: Number(row?.estimated_profit_bdt ?? 0),
    estimatedTotalValueBdt: Number(row?.estimated_total_value_bdt ?? 0),
    remainingProfitBdt: Number(row?.remaining_profit_bdt ?? 0),
    displayPrincipalAmount: Number(row?.display_principal_amount ?? 0),
    displayPrincipalCurrency: String(row?.display_principal_currency ?? 'USD'),
    displayEstimatedTotalValue: Number(row?.display_estimated_total_value ?? 0),
    displayEstimatedTotalValueCurrency: String(row?.display_estimated_total_value_currency ?? 'USD'),
    displayProfitPaid: Number(row?.display_profit_paid ?? 0),
    displayProfitPaidCurrency: String(row?.display_profit_paid_currency ?? 'USD'),
    progressPercent: Number(row?.progress_percent ?? 0),
    daysActive: Number(row?.days_active ?? 0),
    canRedeem: Boolean(row?.can_redeem ?? false),
    canCancel: Boolean(row?.can_cancel ?? false),
    redeemReason: row?.redeem_reason ?? null,
    redeemAvailableAt: row?.redeem_available_at ?? null,
    cancelReason: row?.cancel_reason ?? null,
    cancelAvailableUntil: row?.cancel_available_until ?? null,
    coolingOffHours: Number(row?.cooling_off_hours ?? 0),
    minimumHoldingDays: Number(row?.minimum_holding_days ?? 0),
    earlyExitFeeBdt: Number(row?.early_exit_fee_bdt ?? 0),
    forfeitedProfitBdt: Number(row?.forfeited_profit_bdt ?? 0),
    estimatedExitPayoutBdt: Number(row?.estimated_exit_payout_bdt ?? 0),
    estimatedExitPayoutWallet: Number(row?.estimated_exit_payout_wallet ?? 0),
    estimatedExitPayoutWalletCurrency: String(row?.estimated_exit_payout_wallet_currency ?? 'USD'),
    redeemedAt: row?.redeemed_at ?? null,
    redeemedTransactionReference: row?.redeemed_transaction_reference ?? null,
    cancelledAt: row?.cancelled_at ?? null,
    cancelledTransactionReference: row?.cancelled_transaction_reference ?? null,
    cancelRefundAmount: Number(row?.cancel_refund_amount ?? 0),
    cancelRefundCurrency: String(row?.cancel_refund_currency ?? 'USD'),
    nextPayoutAt: row?.next_payout_at ?? null,
    maturityAt: row?.maturity_at ?? null,
    startedAt: row?.started_at ?? null,
    capitalProtection: row?.capital_protection ?? null,
    note: row?.note ?? null,
    timeline: Array.isArray(row?.timeline) ? row.timeline : [],
    activity: Array.isArray(row?.activity) ? row.activity.map(normalizeInvestmentActivity) : [],
  };
}

export function normalizeInvestmentActivity(row: any): InvestmentActivityItem {
  const bucket = String(row?.bucket ?? 'Deposits');
  return {
    id: String(row?.id ?? row?.reference ?? ''),
    reference: String(row?.reference ?? ''),
    relatedReference: String(row?.related_reference ?? ''),
    investmentReference: row?.investment_reference ? String(row.investment_reference) : null,
    investmentTitle: row?.investment_title ? String(row.investment_title) : null,
    type: String(row?.type ?? 'subscribed'),
    title: String(row?.title ?? 'Investment update'),
    subtitle: String(row?.subtitle ?? ''),
    status: String(row?.status ?? 'success'),
    statusText: String(row?.status_text ?? 'Success'),
    displayAmount: Number(row?.display_amount ?? 0),
    displayCurrency: String(row?.display_currency ?? 'USD'),
    occurredAt: row?.occurred_at ?? null,
    occurredAtDiff: row?.occurred_at_diff ?? null,
    bucket: bucket === 'Returns' || bucket === 'Maturity' || bucket === 'Exits' || bucket === 'Cancellations'
      ? (bucket as 'Returns' | 'Maturity' | 'Exits' | 'Cancellations')
      : 'Deposits',
  };
}

export function formatShortDate(value?: string | null) {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value?: string | null) {
  if (!value) return 'Recent';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString();
}

export function toneFromStatus(status: string) {
  const normalized = String(status).trim().toLowerCase();
  if (normalized === 'matured' || normalized === 'success' || normalized === 'redeemed' || normalized === 'cancelled') return 'success';
  if (normalized === 'active') return 'active';
  return 'neutral';
}
