export type GiftCatalogCountry = {
  id: string;
  code: string;
  name: string;
  currency_code: string;
  currency_name?: string;
  flag_url?: string | null;
};

export type GiftProduct = {
  product_id: number;
  name: string;
  brand_id: number;
  brand_name: string;
  category_name: string;
  country_code: string;
  country_name: string;
  logo_url?: string | null;
  sender_currency_code: string;
  recipient_currency_code: string;
  denomination_type: 'FIXED' | 'RANGE';
  min_recipient_denomination?: number | null;
  max_recipient_denomination?: number | null;
  fixed_recipient_denominations: number[];
  suggested_amounts: number[];
  sender_fee: number;
  sender_fee_percentage: number;
  discount_percentage?: number;
  redeem_instruction?: {
    concise?: string;
    verbose?: string;
  };
};

export type GiftMode = 'Send Gift' | 'Buy for Myself';

export type GiftPreview = {
  product_id: number;
  product_name: string;
  brand_name: string;
  category_name?: string;
  country_code: string;
  country_name: string;
  logo_url?: string | null;
  mode: 'send_gift' | 'buy_for_myself';
  quantity: number;
  sender_name: string;
  sender_email: string;
  recipient_name: string;
  recipient_email: string;
  recipient_amount: number;
  recipient_total: number;
  recipient_currency: string;
  source_currency: string;
  source_amount: number;
  source_fee: number;
  source_total_debit: number;
  provider_sender_currency: string;
  provider_sender_unit_price: number;
  provider_sender_total: number;
  provider_fee: number;
  wallet_balance_before: number;
  wallet_balance_after: number;
  fx_rate: number;
  fx_label?: string;
  occasion?: string;
  note?: string;
  redeem_instruction?: string;
  delivery_eta?: string;
  denomination_type?: string;
};

export type GiftFlowPayload = {
  product: GiftProduct;
  country: GiftCatalogCountry;
  mode: GiftMode;
  senderName: string;
  senderEmail: string;
  recipientName: string;
  recipientEmail: string;
  occasion: string;
  message: string;
  amount: number;
  quantity: number;
  currency: string;
};

export type GiftHistoryRecord = {
  id: string;
  transaction_id: string;
  reference: string;
  product_id?: number;
  product_name: string;
  brand_name: string;
  category_name?: string;
  country_name?: string;
  country_code?: string;
  logo_url?: string | null;
  quantity: number;
  source_amount: number;
  source_fee: number;
  source_total_debit: number;
  source_currency: string;
  recipient_amount?: number;
  recipient_total?: number;
  recipient_currency?: string;
  provider_sender_currency?: string;
  provider_sender_unit_price?: number;
  provider_sender_total?: number;
  provider_fee?: number;
  sender_name?: string;
  sender_email?: string;
  recipient_name: string;
  recipient_email: string;
  status: string;
  status_text: string;
  delivery: string;
  channel: string;
  occasion?: string;
  note?: string;
  created_at?: string;
  created_at_diff?: string;
  provider_transaction_id?: string;
  redeem_instruction?: string;
  delivery_eta?: string;
  timeline?: Array<Record<string, any>>;
};

export const giftModes: GiftMode[] = ['Send Gift', 'Buy for Myself'];
export const giftOccasions = ['Birthday', 'Thank You', 'Holiday', 'Reward', 'Anniversary', 'Congratulations'];

export function normalizeAmount(value: string | number): number {
  const parsed = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function resolveStatusTone(status: string) {
  const normalized = String(status ?? '').toLowerCase();
  if (normalized.includes('pending') || normalized.includes('process')) return 'warning';
  if (normalized.includes('fail') || normalized.includes('cancel') || normalized.includes('reject')) return 'danger';
  return 'success';
}

export function deriveGiftAmountOptions(product?: Partial<GiftProduct> | null): number[] {
  const fixed = Array.isArray(product?.fixed_recipient_denominations)
    ? product?.fixed_recipient_denominations.filter((value) => Number(value) > 0)
    : [];
  if (fixed.length) return fixed.slice(0, 8);

  const suggested = Array.isArray(product?.suggested_amounts)
    ? product?.suggested_amounts.filter((value) => Number(value) > 0)
    : [];
  if (suggested.length) return suggested.slice(0, 8);

  const min = Number(product?.min_recipient_denomination ?? 0);
  const max = Number(product?.max_recipient_denomination ?? 0);
  if (min > 0 && max > min) {
    return [min, Number(((min + max) / 2).toFixed(2)), max];
  }

  return [];
}

export function brandGradient(seed?: string | null): [string, string] {
  const value = String(seed ?? '').trim().toLowerCase();
  if (value.includes('amazon')) return ['#F59E0B', '#F97316'];
  if (value.includes('apple')) return ['#111827', '#4B5563'];
  if (value.includes('google')) return ['#2563EB', '#7C3AED'];
  if (value.includes('steam')) return ['#0F172A', '#1D4ED8'];
  if (value.includes('spotify')) return ['#16A34A', '#22C55E'];
  if (value.includes('netflix')) return ['#B91C1C', '#DC2626'];
  return ['#5B2EFF', '#7C3AED'];
}
