import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

export type BillCategory = {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
};

export type Biller = {
  id: string;
  name: string;
  code: string;
  accountLabel: string;
  accountPlaceholder: string;
  fieldHint: string;
  minAmount: number;
  maxAmount: number;
  feeBdt: number;
  settlementEta: string;
  supportsCustomerName: boolean;
  supportsBillingMonth: boolean;
  logoUrl: string | null;
};

export type RecentBill = {
  reference: string;
  categoryId: string;
  billerId: string;
  billerName: string;
  accountNumber: string;
  customerName: string;
  billingMonth: string;
  amount: number;
  when: string;
  createdAt: string;
};

/** A biller someone has paid, kept to pay again in one tap. */
export type SavedBiller = {
  id: number;
  categoryId: string;
  billerId: string;
  billerName: string;
  accountNumber: string;
  accountLast4: string;
  customerName: string;
  nickname: string;
  lastAmount: number;
  lastPaidAt: string;
};

/** Every biller in one list, with the category it belongs to. */
export type BillerEntry = Biller & { categoryId: string; categoryName: string; categoryColor: string };

/** What a bill payment starts from: an empty form, or a past bill to pay again. */
export type BillDraft = {
  categoryId: string;
  billerId?: string;
  accountNumber?: string;
  customerName?: string;
  billingMonth?: string;
  amount?: number;
};

const text = (value: unknown) => String(value ?? '').trim();

function sameKey(a: unknown, b: unknown) {
  const norm = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, '_');
  return norm(a) !== '' && norm(a) === norm(b);
}

/** The Bangladesh bill catalog, the wallet it pays from, and recent bills; cached across the flow. */
export function useBillPayCatalog() {
  const query = useQuery({
    queryKey: ['wallet-bill-pay-catalog'],
    queryFn: () => userService.getWalletBillPayCreate(),
    staleTime: 30_000,
  });
  const data = query.data as Record<string, any> | undefined;

  return useMemo(() => {
    const categories: BillCategory[] = (Array.isArray(data?.categories) ? data!.categories : []).map((row: any) => ({
      id: text(row?.id),
      name: text(row?.name),
      icon: text(row?.icon) || 'receipt-outline',
      color: text(row?.color),
      description: text(row?.description),
    }));

    const billersByCategory: Record<string, Biller[]> = {};
    const rawBillers = data?.billers && typeof data.billers === 'object' ? data.billers : {};
    for (const [key, rows] of Object.entries(rawBillers)) {
      billersByCategory[key] = (Array.isArray(rows) ? rows : []).map((row: any) => ({
        id: text(row?.id),
        name: text(row?.name),
        code: text(row?.code),
        accountLabel: text(row?.account_label) || 'Account number',
        accountPlaceholder: text(row?.account_placeholder),
        fieldHint: text(row?.field_hint),
        minAmount: Number(row?.min_amount ?? 0) || 0,
        maxAmount: Number(row?.max_amount ?? 0) || 0,
        feeBdt: Number(row?.fee_bdt ?? 0) || 0,
        settlementEta: text(row?.settlement_eta),
        supportsCustomerName: Boolean(row?.supports_customer_name),
        supportsBillingMonth: Boolean(row?.supports_billing_month),
        logoUrl: text(row?.logo_url) || null,
      }));
    }

    const recentBills: RecentBill[] = (Array.isArray(data?.recent_bills) ? data!.recent_bills : [])
      .map((row: any) => {
        const category = categories.find(
          (item) => sameKey(item.id, row?.category) || sameKey(item.name, row?.category),
        );
        const billers = category ? (billersByCategory[category.id] ?? []) : [];
        const biller = billers.find((item) => sameKey(item.id, row?.biller_id) || sameKey(item.name, row?.biller));
        return {
          reference: text(row?.trx ?? row?.bill_payment_id),
          categoryId: category?.id ?? '',
          billerId: biller?.id ?? '',
          billerName: biller?.name ?? text(row?.biller),
          accountNumber: text(row?.account_number),
          customerName: text(row?.customer_name),
          billingMonth: text(row?.billing_month),
          amount: Number(row?.amount ?? 0) || 0,
          when: text(row?.created_at_diff ?? row?.created_at),
          createdAt: text(row?.created_at),
        };
      })
      // Only bills the catalog still knows can be paid again.
      .filter((bill: RecentBill) => bill.categoryId && bill.billerId && bill.accountNumber);

    const savedBillers: SavedBiller[] = (Array.isArray(data?.saved_billers) ? data!.saved_billers : [])
      .map((row: any) => ({
        id: Number(row?.id ?? 0),
        categoryId: text(row?.category),
        billerId: text(row?.biller_id),
        billerName: text(row?.biller_name),
        accountNumber: text(row?.account_number),
        accountLast4: text(row?.account_last4),
        customerName: text(row?.customer_name),
        nickname: text(row?.nickname),
        lastAmount: Number(row?.last_amount ?? 0) || 0,
        lastPaidAt: text(row?.last_paid_at),
      }))
      .filter((row: SavedBiller) => row.id > 0 && row.billerId && row.accountNumber);

    const allBillers: BillerEntry[] = categories.flatMap((category) =>
      (billersByCategory[category.id] ?? []).map((biller) => ({
        ...biller,
        categoryId: category.id,
        categoryName: category.name,
        categoryColor: category.color,
      })),
    );

    const wallet = data?.source?.wallet ?? data?.wallet ?? {};
    const walletCurrency = text(
      data?.source?.active_currency ?? data?.active_currency ?? wallet?.currency,
    ).toUpperCase();

    return {
      categories,
      billersByCategory,
      recentBills,
      savedBillers,
      allBillers,
      wallet: {
        currency: walletCurrency || 'USD',
        balance: Number(wallet?.available_balance ?? 0) || 0,
      },
      isLoading: query.isLoading,
      error: query.isError ? extractApiErrorMessage(query.error, "We couldn't load the billers.") : null,
      refetch: query.refetch,
    };
  }, [data, query.error, query.isError, query.isLoading, query.refetch]);
}

/** Billing months to offer: this month and the two before, as YYYY-MM. */
export function recentBillingMonths(now = new Date()) {
  return [0, 1, 2].map((back) => {
    const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const label = date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
    return { value, label };
  });
}

/** "••6789" style, so account numbers don't show in full on shared screens. */
export function maskAccount(value: string) {
  const digits = value.trim();
  return digits.length > 4 ? `••${digits.slice(-4)}` : digits;
}
