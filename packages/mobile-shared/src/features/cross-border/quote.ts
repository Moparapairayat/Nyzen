import { useEffect, useRef, useState } from 'react';
import { extractApiErrorMessage } from '../../lib/api/helpers';

/** Which box the person is typing in: what leaves their balance, or what arrives. */
export type AmountSide = 'send' | 'receive';

/** A priced transfer: what leaves the balance, what arrives, and for how long the rate holds. */
export type TransferQuote = {
  id?: string;
  send: number;
  receive: number;
  fee: number;
  total: number;
  rate: number;
  expiresAt?: number;
  limitLeft?: number;
  fxLabel?: string;
  /** Wallet payouts: what the recipient pays to cash out, and any government bonus. */
  cashOut?: number;
  incentive?: number;
};

/** Reads a bank or wallet preview; the side being typed fills in whatever the server leaves out. */
export function readTransferQuote(data: any, side: AmountSide, typed: number): TransferQuote | null {
  const quote = data?.quote;
  if (!quote) return null;
  const receive = Number(quote.recipient_gets ?? quote.payout_amount ?? (side === 'receive' ? typed : 0));
  // `source_fee` is ours; a bare `fee` is only read when the server sends nothing else.
  const fee = Number(quote.source_fee ?? quote.fee ?? 0);
  const total = Number(quote.total_debit ?? 0);
  const send = Number(quote.send_amount ?? quote.source_amount ?? (total ? total - fee : side === 'send' ? typed : 0));
  const rate = Number(quote.rate ?? quote.fx_rate ?? (send > 0 ? receive / send : 1)) || 1;
  const expires = quote.expires_at ? new Date(quote.expires_at).getTime() : NaN;
  const limit = Number(quote.limit_remaining);
  return {
    id: quote.quote_id ?? quote.id,
    send,
    receive,
    fee,
    total: total || send + fee,
    rate,
    expiresAt: Number.isFinite(expires) ? expires : undefined,
    limitLeft: quote.limit_remaining !== undefined && Number.isFinite(limit) ? limit : undefined,
    fxLabel: quote.fx_label,
    cashOut: Number(quote.cash_out_fee ?? 0) || 0,
    incentive: Number(quote.incentive_amount ?? 0) || 0,
  };
}

/** "1234567.5" → "1,234,567.5", keeping exactly the decimals that were typed. */
export function groupDigits(value: string) {
  const group = (part: string) => part.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const [whole, fraction] = value.split('.');
  return fraction !== undefined ? `${group(whole)}.${fraction}` : group(whole);
}

/** "1 USD = 121.60 BDT": small rates get four decimals so they still say something. */
export function rateText(rate: number) {
  return rate.toFixed(rate >= 10 ? 2 : 4);
}

/**
 * Prices a transfer shortly after typing stops, drops answers that arrive out of order,
 * counts down the held rate and asks again when it runs out.
 * `deps` are whatever else changes the price (the balance, the side, an option).
 */
export function useTransferQuote(
  typed: number,
  side: AmountSide,
  fetchQuote: () => Promise<unknown>,
  deps: unknown[],
  enabled = true,
) {
  const [quote, setQuote] = useState<TransferQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [requote, setRequote] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    setError(null);
    if (typed <= 0 || !enabled) {
      setQuote(null);
      setQuoting(false);
      return undefined;
    }
    const id = ++request.current;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const data = await fetchQuote();
        if (id === request.current) setQuote(readTransferQuote(data, side, typed));
      } catch (quoteError) {
        if (id === request.current) {
          setQuote(null);
          setError(extractApiErrorMessage(quoteError, 'We couldn’t price this transfer. Try again.'));
        }
      } finally {
        if (id === request.current) setQuoting(false);
      }
    }, 450);
    return () => clearTimeout(timer);
    // fetchQuote is rebuilt every render; what it depends on is in `deps`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, side, enabled, requote, ...deps]);

  useEffect(() => {
    if (!quote?.expiresAt) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote?.expiresAt]);

  const secondsLeft = quote?.expiresAt ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : null;
  useEffect(() => {
    if (secondsLeft === 0) setRequote((value) => value + 1);
  }, [secondsLeft]);

  return { quote, quoting, error, secondsLeft };
}

type Balance = { currency: string; amount: number };

/** The balance that pays: the one on show, unless it's empty and another has money. */
export function useSourceBalance(balances: Balance[], initial: string) {
  const [source, setSource] = useState(initial);
  useEffect(() => {
    const own = balances.find((row) => row.currency === source);
    if ((!own || own.amount <= 0) && balances.length) {
      const best = [...balances].sort((a, b) => b.amount - a.amount)[0];
      if (best && best.amount > 0) setSource(best.currency);
    }
    // Only when the balances first arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balances.length]);
  const balance = balances.find((row) => row.currency === source)?.amount;
  return { source, setSource, balance };
}
