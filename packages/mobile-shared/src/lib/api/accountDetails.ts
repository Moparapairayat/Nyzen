// Account details (the bank details people abroad pay you with) are NyZen bank accounts on the
// backend. These helpers read a bank account reply into the shape the account-details screens use.

export type AccountDetailsReply = {
  /** none: never requested · pending: being set up · active · payment_due · suspended · unsupported */
  status: string;
  requested_at?: string;
  account_id?: string | number;
  account_details: Record<string, string> | null;
  pricing: { setup_fee: number; monthly_fee: number; transfer_fee_label: string } | null;
  billing: {
    payment_due_amount: number;
    payment_due_currency: string;
    payment_due_since: string;
    grace_expires_at: string;
    closure_date: string;
    next_monthly_charge_date: string;
  } | null;
  eligibility: Record<string, any> | null;
  is_default?: boolean;
  rejection_reason?: string;
};

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

export function toAccountDetails(code: string, data: Record<string, any> | null | undefined): AccountDetailsReply {
  const account = data?.account && typeof data.account === 'object' ? data.account : null;
  const supported =
    data?.supported_account && typeof data.supported_account === 'object' ? data.supported_account : null;
  const status = text(account?.status).toLowerCase();
  const number = text(account?.account_number);
  const ready = Boolean(account) && account.account_ready !== false && number !== '' && number !== 'pending';
  const pending = Boolean(account) && (!ready || /pending|review/.test(status));
  const routing = text(account?.routing_number ?? account?.routing);

  return {
    status: !account ? (supported ? 'none' : 'unsupported') : pending ? 'pending' : status || 'active',
    requested_at: text(account?.opened_at ?? account?.openedAt) || undefined,
    account_id: account?.id,
    is_default: Boolean(account?.is_default),
    account_details:
      account && !pending
        ? {
            account_holder: text(account.account_name ?? account.accountName),
            account_number: number,
            routing_number: routing,
            wire_routing_number: text(account.wire_routing_number),
            sort_code: '',
            iban: text(account.iban),
            bic: text(account.swift_code ?? account.swift),
            bank_name: text(account.bank_name ?? account.bank),
            bank_address: text(account.bank_address),
            account_type: text(account.account_type),
          }
        : null,
    pricing: supported
      ? {
          setup_fee: Number(supported.setup_fee ?? 0) || 0,
          monthly_fee: Number(supported.monthly_fee ?? 0) || 0,
          transfer_fee_label: text(supported.transfer_fee_label),
        }
      : null,
    billing: account
      ? {
          payment_due_amount: Number(account.payment_due_amount ?? 0) || 0,
          payment_due_currency: text(account.payment_due_currency) || code,
          payment_due_since: text(account.payment_due_since),
          grace_expires_at: text(account.grace_expires_at),
          closure_date: text(account.closure_date),
          next_monthly_charge_date: text(account.next_monthly_charge_date),
        }
      : null,
    eligibility: data?.eligibility && typeof data.eligibility === 'object' ? data.eligibility : null,
  };
}
