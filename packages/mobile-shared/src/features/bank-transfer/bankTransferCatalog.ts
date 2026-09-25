import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../lib/api/helpers';
import { bankTransferApi } from './api';
import { walletApi } from '../../lib/api/wallet';
import { CORRIDORS, type Corridor, OTHER_CORRIDOR, corridorFor, countryOf } from './corridors';

/** A bank the server lists, used to suggest bank names. */
export type Bank = {
  id: string;
  name: string;
  code?: string;
  countryCode?: string;
  currency?: string;
  swiftCode?: string;
};

/** A saved bank account, to send to again in one tap. */
export type SavedAccount = {
  id: string;
  nickname: string;
  bankName: string;
  country: string;
  currency?: string;
  accountName: string;
  accountNumber: string;
  maskedAccountNumber: string;
  fields: Record<string, string>;
};

export type RecipientType = 'person' | 'business';

/** Everything the transfer carries from one step to the next. */
export type BankDraft = {
  country: string;
  currency: string;
  recipientType: RecipientType;
  accountName: string;
  /** The country's own details, keyed as its corridor names them (iban, sort_code, …). */
  fields: Record<string, string>;
  bankName?: string;
  purpose?: string;
  savedId?: string;
  reference?: string;
  note?: string;
  save?: boolean;
  nickname?: string;
};

const text = (value: unknown) => String(value ?? '').trim();

/** "•••• 4821". */
export const maskAccount = (value: string) => (value.length > 4 ? `•••• ${value.slice(-4)}` : value);

/** The number that identifies the account itself, whatever the country calls it. */
export const accountNumberOf = (fields: Record<string, string>) => fields.iban || fields.account_number || '';

/** Where the money can go: the server's list when it sends one, else the app's own. */
export function useCorridors(): Corridor[] {
  const query = useQuery({
    queryKey: ['bank-transfer-create'],
    queryFn: () => bankTransferApi.getBankTransferCreate(),
    staleTime: 30_000,
  });
  return useMemo(() => {
    const allowed = Array.isArray(query.data?.countries)
      ? new Set(query.data.countries.map((row: any) => text(row?.code ?? row).toUpperCase()))
      : null;
    return allowed ? CORRIDORS.filter((item) => allowed.has(item.country)) : CORRIDORS;
  }, [query.data?.countries]);
}

/** Banks, saved accounts and balances for sending to a bank. */
export function useBankTransferCatalog() {
  const createQuery = useQuery({
    queryKey: ['bank-transfer-create'],
    queryFn: () => bankTransferApi.getBankTransferCreate(),
    staleTime: 30_000,
  });
  const savedQuery = useQuery({
    queryKey: ['bank-transfer-beneficiaries'],
    queryFn: () => bankTransferApi.getBankTransferBeneficiaries({ limit: 50 }),
    staleTime: 30_000,
  });
  const walletQuery = useQuery({
    queryKey: ['wallet-summary', 'bank-transfer'],
    queryFn: () => walletApi.getWalletSummary(),
    staleTime: 15_000,
  });

  const banks = useMemo<Bank[]>(() => {
    const rows = Array.isArray(createQuery.data?.banks) ? createQuery.data.banks : [];
    return rows
      .map((row: any) => ({
        id: text(row?.id),
        name: text(row?.name),
        code: text(row?.code) || undefined,
        countryCode: text(row?.country_code).toUpperCase() || undefined,
        currency: text(row?.currency).toUpperCase() || undefined,
        swiftCode: text(row?.swift_code) || undefined,
      }))
      .filter((row: Bank) => row.id && row.name);
  }, [createQuery.data?.banks]);

  const savedAccounts = useMemo<SavedAccount[]>(() => {
    const rows = Array.isArray(savedQuery.data?.beneficiaries)
      ? savedQuery.data.beneficiaries
      : Array.isArray(createQuery.data?.beneficiaries)
        ? createQuery.data.beneficiaries
        : [];
    return rows
      .map((row: any) => {
        const accountNumber = text(row?.iban ?? row?.account_number);
        const accountName = text(row?.account_name ?? row?.beneficiary_name);
        const country = countryOf(text(row?.country_code).toUpperCase() || undefined, accountNumber);
        const fields: Record<string, string> = {};
        const details = row?.details && typeof row.details === 'object' ? row.details : {};
        Object.entries(details).forEach(([key, value]) => {
          if (text(value)) fields[key] = text(value);
        });
        if (/^[A-Z]{2}\d{2}/i.test(accountNumber)) fields.iban ??= accountNumber.toUpperCase();
        else if (accountNumber) fields.account_number ??= accountNumber;
        if (text(row?.routing_number)) {
          fields[country === 'GB' ? 'sort_code' : 'routing_number'] ??= text(row.routing_number).replace(/\D/g, '');
        }
        if (text(row?.swift_code)) fields.swift_code ??= text(row.swift_code).toUpperCase();
        if (text(row?.bank_name)) fields.bank_name ??= text(row.bank_name);
        return {
          id: text(row?.id),
          nickname: text(row?.nickname ?? row?.title) || accountName,
          bankName: text(row?.bank_name),
          country,
          currency: text(row?.currency).toUpperCase() || undefined,
          accountName,
          accountNumber,
          maskedAccountNumber: text(row?.masked_account_number) || maskAccount(accountNumber),
          fields,
        };
      })
      .filter((row: SavedAccount) => row.id && row.accountNumber);
  }, [savedQuery.data?.beneficiaries, createQuery.data?.beneficiaries]);

  // Balances the transfer can be paid from, largest first.
  const balances = useMemo(() => {
    const rows: any[] = Array.isArray(walletQuery.data?.wallets) ? walletQuery.data.wallets : [];
    return rows
      .map((row) => ({
        currency: text(row?.currency).toUpperCase(),
        amount: Number(row?.available_balance ?? row?.balance ?? 0) || 0,
      }))
      .filter((row) => row.currency);
  }, [walletQuery.data?.wallets]);

  /** A saved account as a ready-to-send draft. */
  const draftFor = (account: SavedAccount): BankDraft => {
    const corridor = corridorFor(account.country) ?? OTHER_CORRIDOR;
    return {
      country: corridor.country,
      currency:
        account.currency && corridor.currencies.includes(account.currency) ? account.currency : corridor.currencies[0],
      recipientType: 'person',
      accountName: account.accountName,
      fields: account.fields,
      bankName: account.bankName || undefined,
      savedId: account.id,
    };
  };

  return {
    banks,
    savedAccounts,
    balances,
    draftFor,
    isLoading: createQuery.isLoading || savedQuery.isLoading,
    error: createQuery.isError
      ? extractApiErrorMessage(createQuery.error, 'We couldn’t load bank transfers. Please try again.')
      : null,
    refetch: () => {
      void createQuery.refetch();
      void savedQuery.refetch();
    },
  };
}
