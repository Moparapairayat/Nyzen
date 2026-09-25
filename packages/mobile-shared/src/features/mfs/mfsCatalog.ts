import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../lib/api/helpers';
import { mfsApi } from './api';
import { walletApi } from '../../lib/api/wallet';
import { WALLET_CORRIDORS, type WalletCorridor, corridorOfWallet, nationalNumber } from './mfsCorridors';

/** Someone sent to before, to send to again in one tap. */
export type MfsRecipient = {
  key: string;
  country: string;
  walletId: string;
  walletName: string;
  address: string;
  recipientName: string;
  purpose: string;
  lastAmount: number;
};

/** Everything the transfer carries from one step to the next. */
export type MfsDraft = {
  country: string;
  walletId: string;
  /** A national mobile number, or a UPI ID. */
  address: string;
  recipientName?: string;
  /** The name the wallet has on file, when it told us. */
  verifiedName?: string;
  purpose?: string;
  notifySms?: boolean;
};

const text = (value: unknown) => String(value ?? '').trim();

/** Where money can be sent: the server's list of countries when it sends one, else the app's own. */
export function useWalletCorridors(): WalletCorridor[] {
  const query = useQuery({
    queryKey: ['mfs-catalog'],
    queryFn: () => mfsApi.getMfsCatalog(),
    staleTime: 30_000,
  });
  return useMemo(() => {
    const allowed = Array.isArray(query.data?.countries)
      ? new Set(query.data.countries.map((row: any) => text(row?.code ?? row).toUpperCase()))
      : null;
    return allowed ? WALLET_CORRIDORS.filter((item) => allowed.has(item.country)) : WALLET_CORRIDORS;
  }, [query.data?.countries]);
}

/** People sent to recently, and the balances a transfer can be paid from. */
export function useMfsCatalog() {
  const query = useQuery({
    queryKey: ['mfs-catalog'],
    queryFn: () => mfsApi.getMfsCatalog(),
    staleTime: 30_000,
  });
  const walletQuery = useQuery({
    queryKey: ['wallet-summary', 'mfs'],
    queryFn: () => walletApi.getWalletSummary(),
    staleTime: 15_000,
  });

  const recipients = useMemo<MfsRecipient[]>(() => {
    const rows = Array.isArray(query.data?.recent_recipients) ? query.data.recent_recipients : [];
    const seen = new Set<string>();
    const list: MfsRecipient[] = [];
    for (const row of rows) {
      const walletId = text(row?.provider_id).toLowerCase();
      const corridor = corridorOfWallet(walletId);
      const raw = text(row?.account_number);
      if (!corridor || !raw) continue;
      const wallet = corridor.wallets.find((item) => item.id === walletId);
      const address = wallet?.address === 'upi' ? raw : nationalNumber(raw, corridor.dialCode);
      const key = `${walletId}:${address}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        country: corridor.country,
        walletId,
        walletName: wallet?.name ?? text(row?.provider_name),
        address,
        recipientName: text(row?.recipient_name),
        purpose: text(row?.purpose),
        lastAmount: Number(row?.payout_amount ?? 0) || 0,
      });
    }
    return list.slice(0, 10);
  }, [query.data?.recent_recipients]);

  const balances = useMemo(() => {
    const rows: any[] = Array.isArray(walletQuery.data?.wallets) ? walletQuery.data.wallets : [];
    return rows
      .map((row) => ({
        currency: text(row?.currency).toUpperCase(),
        amount: Number(row?.available_balance ?? row?.balance ?? 0) || 0,
      }))
      .filter((row) => row.currency);
  }, [walletQuery.data?.wallets]);

  return {
    recipients,
    balances,
    isLoading: query.isLoading,
    error: query.isError
      ? extractApiErrorMessage(query.error, 'We couldn’t load mobile wallets. Please try again.')
      : null,
    refetch: query.refetch,
  };
}
