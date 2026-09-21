import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

export type AirtimeCountry = {
  code: string;
  name: string;
  callingCode: string;
  currency: string;
};

/** One top-up product: a plain operator, or one of its data/bundle plans. */
export type AirtimeOperator = {
  id: number;
  name: string;
  logoUrl: string | null;
  suggestedAmounts: number[];
  fixedAmounts: number[];
  packs: Array<{ amount: number; description: string | null }>;
  isData: boolean;
  isBundle: boolean;
  isPin: boolean;
  /** 'FIXED' operators only sell set amounts; 'RANGE' takes any amount between the limits. */
  denomination: 'FIXED' | 'RANGE' | '';
  senderCurrency: string;
  destinationCurrency: string;
  supportsLocalAmounts: boolean;
  walletCurrency: string;
  minAmount: number | null;
  maxAmount: number | null;
};

/** A number this account has topped up before. */
export type RecentRecharge = {
  reference: string;
  phone: string;
  countryCode: string;
  operatorId: number | null;
  operatorName: string;
  amount: number;
  currency: string;
  when: string;
};

const text = (value: unknown) => String(value ?? '').trim();
const positive = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

/** The country's flag, from its two letters. */
export function flagEmoji(countryCode?: string | null) {
  const code = text(countryCode).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌍';
  return String.fromCodePoint(...code.split('').map((char) => 127397 + char.charCodeAt(0)));
}

/** Digits only, without the country's dial code however it was typed. */
export function normalizePhone(value: string, callingCode?: string | null) {
  const digits = text(value).replace(/\D/g, '');
  const dialCode = text(callingCode).replace(/\D/g, '');
  if (!digits || !dialCode) return digits;
  if (digits.startsWith(`00${dialCode}`)) return digits.slice(dialCode.length + 2);
  if (digits.startsWith(dialCode)) return digits.slice(dialCode.length);
  return digits;
}

/** "+880 1711 220334", for showing a number back to someone. */
export function formatPhone(phone: string, callingCode?: string | null) {
  const dial = text(callingCode).replace(/\D/g, '');
  let digits = text(phone).replace(/\D/g, '');
  // The national leading zero has no place after the country's dial code.
  if (dial && digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  const spaced = digits.length > 7 ? `${digits.slice(0, digits.length - 6)} ${digits.slice(-6)}` : digits;
  return dial ? `+${dial} ${spaced}` : spaced;
}

export function mapOperator(row: any): AirtimeOperator | null {
  const id = Number(row?.id);
  const name = text(row?.name);
  if (!Number.isFinite(id) || id <= 0 || !name) return null;

  const amounts = (value: unknown) =>
    (Array.isArray(value) ? value : []).map((item: any) => Number(item)).filter((item: number) => item > 0);

  return {
    id,
    name,
    logoUrl: (Array.isArray(row?.logo_urls) ? row.logo_urls.map(text).filter(Boolean) : [])[0] ?? null,
    suggestedAmounts: amounts(row?.suggested_amounts),
    fixedAmounts: amounts(row?.fixed_amounts),
    packs: (Array.isArray(row?.fixed_amount_details) ? row.fixed_amount_details : [])
      .map((item: any) => ({ amount: Number(item?.amount), description: text(item?.description) || null }))
      .filter((item: { amount: number }) => Number.isFinite(item.amount) && item.amount > 0),
    isData: Boolean(row?.is_data_product),
    isBundle: Boolean(row?.is_bundle_product),
    isPin: Boolean(row?.is_pin_product),
    denomination:
      text(row?.denomination_type).toUpperCase() === 'FIXED' ? 'FIXED' : text(row?.denomination_type) ? 'RANGE' : '',
    senderCurrency: text(row?.sender_currency_code).toUpperCase(),
    destinationCurrency: text(row?.destination_currency_code).toUpperCase(),
    supportsLocalAmounts: Boolean(row?.supports_local_amounts),
    walletCurrency: text(row?.wallet_currency).toUpperCase(),
    minAmount: positive(row?.wallet_min_amount),
    maxAmount: positive(row?.wallet_max_amount),
  };
}

/** Operators of the same brand, e.g. "Robi" and "Robi Data", belong together. */
export function operatorFamily(name: string) {
  return text(name)
    .toLowerCase()
    .replace(/\b(data|bundle|bundles|top[\s-]?up|airtime)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Every country the provider can send airtime to. */
export function useAirtimeCountries() {
  const query = useQuery({
    queryKey: ['airtime-countries'],
    queryFn: () => userService.getAirtimeCountries(),
    staleTime: 10 * 60_000,
  });

  return useMemo(() => {
    const rows = Array.isArray((query.data as any)?.countries) ? (query.data as any).countries : [];
    const countries: AirtimeCountry[] = rows
      .map((row: any) => ({
        code: text(row?.iso_name).toUpperCase(),
        name: text(row?.name),
        callingCode: text(row?.calling_codes?.[0] ?? row?.calling_code).replace(/\D/g, ''),
        currency: text(row?.currency_code).toUpperCase(),
      }))
      .filter((row: AirtimeCountry) => row.code.length === 2 && Boolean(row.name))
      .sort((a: AirtimeCountry, b: AirtimeCountry) => a.name.localeCompare(b.name));

    return {
      countries,
      isLoading: query.isLoading,
      error: query.isError ? extractApiErrorMessage(query.error, "We couldn't load the countries.") : null,
    };
  }, [query.data, query.error, query.isError, query.isLoading]);
}

/** The operators of one country, in the wallet's own currency. */
export function useAirtimeOperators(countryCode: string) {
  const query = useQuery({
    queryKey: ['airtime-operators', countryCode],
    queryFn: () => userService.getAirtimeOperatorsByCountry(countryCode),
    enabled: Boolean(countryCode),
    staleTime: 5 * 60_000,
  });

  return useMemo(() => {
    const rows = Array.isArray((query.data as any)?.operators) ? (query.data as any).operators : [];
    const operators = rows.map(mapOperator).filter(Boolean) as AirtimeOperator[];

    return {
      operators,
      isLoading: query.isLoading,
      error: query.isError ? extractApiErrorMessage(query.error, "We couldn't load the operators.") : null,
    };
  }, [query.data, query.error, query.isError, query.isLoading]);
}

/** Numbers topped up before, newest first and one row per number. */
export function useRecentRecharges() {
  const query = useQuery({
    queryKey: ['airtime-recents'],
    queryFn: () => userService.getAirtimeHistory(),
    staleTime: 60_000,
  });

  return useMemo(() => {
    const data = query.data as Record<string, any> | undefined;
    const rows = Array.isArray(data?.histories) ? data!.histories : Array.isArray(data?.top_ups) ? data!.top_ups : [];
    const seen = new Set<string>();
    const recents: RecentRecharge[] = [];

    for (const row of rows) {
      const phone = text(row?.recipient ?? row?.phone_number).replace(/\D/g, '');
      if (!phone || seen.has(phone)) continue;
      seen.add(phone);
      recents.push({
        reference: text(row?.trx ?? row?.reference),
        phone,
        countryCode: text(row?.country_code).toUpperCase(),
        operatorId:
          Number.isFinite(Number(row?.operator_id)) && Number(row?.operator_id) > 0 ? Number(row.operator_id) : null,
        operatorName: text(row?.operator_name),
        amount: Number(row?.amount ?? 0) || 0,
        currency: text(row?.wallet_currency).toUpperCase(),
        when: text(row?.created_at_diff ?? row?.created_at),
      });
      if (recents.length >= 8) break;
    }

    return { recents, isLoading: query.isLoading, refetch: query.refetch };
  }, [query.data, query.isLoading, query.refetch]);
}

/** Bangladesh prefixes, so the right operator shows before the provider answers. */
const LOCAL_PREFIXES: Record<string, Array<{ prefixes: string[]; keywords: string[] }>> = {
  BD: [
    { prefixes: ['013', '017'], keywords: ['grameenphone', 'gp'] },
    { prefixes: ['014', '019'], keywords: ['banglalink'] },
    { prefixes: ['015'], keywords: ['teletalk'] },
    { prefixes: ['016'], keywords: ['airtel'] },
    { prefixes: ['018'], keywords: ['robi'] },
  ],
};

const MIN_DETECT_DIGITS: Record<string, number> = { BD: 3 };

function guessFromPrefix(countryCode: string, phone: string, operators: AirtimeOperator[]) {
  const rules = LOCAL_PREFIXES[text(countryCode).toUpperCase()];
  if (!rules?.length || phone.length < 3) return null;
  const rule = rules.find((item) => item.prefixes.some((prefix) => phone.startsWith(prefix)));
  if (!rule) return null;
  return (
    operators.find((operator) => rule.keywords.some((keyword) => operator.name.toLowerCase().includes(keyword))) ?? null
  );
}

type MatchState = {
  operator: AirtimeOperator | null;
  /** Set while only the local prefix guess has answered, not the provider. */
  provisional: boolean;
  isDetecting: boolean;
  message: string | null;
};

/**
 * Works out the operator for a number: the local prefix answers instantly where we
 * know it, the provider confirms a moment later, and every answer is remembered.
 */
export function useOperatorMatch(args: {
  countryCode: string;
  phone: string;
  callingCode: string;
  operators: AirtimeOperator[];
}) {
  const { countryCode, phone, callingCode, operators } = args;
  const minDigits = MIN_DETECT_DIGITS[text(countryCode).toUpperCase()] ?? 6;
  const enough = Boolean(countryCode) && phone.length >= minDigits;
  const cache = useRef<Record<string, { operator: AirtimeOperator | null; message: string | null }>>({});
  const [state, setState] = useState<MatchState>({
    operator: null,
    provisional: false,
    isDetecting: false,
    message: null,
  });

  useEffect(() => {
    if (!enough) {
      setState({
        operator: null,
        provisional: false,
        isDetecting: false,
        message: phone.length
          ? `Enter ${minDigits} digits and we'll find the operator.`
          : 'Enter a mobile number to find its operator.',
      });
      return;
    }

    const key = `${countryCode}:${phone}`;
    const cached = cache.current[key];
    if (cached) {
      setState({
        operator: cached.operator,
        provisional: false,
        isDetecting: false,
        message: cached.operator ? null : cached.message,
      });
      return;
    }

    const guess = guessFromPrefix(countryCode, phone, operators);
    // A longer number of the same line was already matched: reuse that answer.
    let earlier: AirtimeOperator | null = null;
    for (const cacheKey of Object.keys(cache.current)) {
      const known = cache.current[cacheKey];
      if (!known?.operator || !cacheKey.startsWith(`${countryCode}:`)) continue;
      if (phone.startsWith(cacheKey.slice(countryCode.length + 1))) earlier = known.operator;
    }
    setState({
      operator: earlier ?? guess ?? null,
      provisional: Boolean(earlier ?? guess),
      isDetecting: true,
      message: null,
    });

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await userService.detectAirtimeOperator({
          country_code: countryCode,
          phone_number: phone,
          calling_code: callingCode || undefined,
        });
        if (!active) return;
        const matched = response?.matched ? mapOperator(response?.operator) : null;
        const message = text(response?.message) || 'We couldn’t match this number. Pick the operator yourself.';
        cache.current[key] = { operator: matched, message: matched ? null : message };
        setState({
          operator: matched ?? null,
          provisional: false,
          isDetecting: false,
          message: matched ? null : message,
        });
      } catch (error) {
        if (!active) return;
        const message = extractApiErrorMessage(error, "We couldn't match this number. Pick the operator yourself.");
        cache.current[key] = { operator: null, message };
        setState({ operator: null, provisional: false, isDetecting: false, message });
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [callingCode, countryCode, enough, minDigits, operators, phone]);

  return state;
}

/** The amounts to offer for an operator, in the wallet's currency. */
export function quickAmounts(operator: AirtimeOperator | null, fallback: number[]) {
  const suggested = operator?.suggestedAmounts.filter((value) => value > 0) ?? [];
  if (suggested.length) return suggested.slice(0, 8);
  const fixed = operator?.fixedAmounts.filter((value) => value > 0) ?? [];
  if (fixed.length) return fixed.slice(0, 8);
  return fallback;
}
