import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';

export type RewardSummary = {
  available: number;
  total: number;
  thisMonth: number;
  redeemed: number;
  expiring: number;
  nextTierTarget: number;
  tier: string;
};

export type RewardActivity = {
  id: string;
  title: string;
  subtitle: string;
  points: number;
  kind: 'earned' | 'redeemed' | 'expired';
  at?: string;
};

export type Mission = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  points: number;
  /** 0 to 1. */
  progress: number;
};

export type Boost = { id: string; title: string; subtitle: string; icon: string };

export type RedeemOption = {
  id: string;
  title: string;
  subtitle: string;
  points: number;
  value: string;
  eligible: boolean;
};

export type RedeemPolicy = {
  canRedeem: boolean;
  blockedReason: string | null;
  min: number;
  max: number;
  dailyLeft: number;
};

/** The levels points move you through, in order. */
export const TIERS = ['Starter', 'Silver', 'Gold', 'Platinum'];

export const nextTierAfter = (tier: string) => {
  const index = TIERS.findIndex((item) => item.toLowerCase() === tier.toLowerCase());
  return index >= 0 && index < TIERS.length - 1 ? TIERS[index + 1] : null;
};

/** "1,240 pts". */
export const formatPoints = (value: number) => `${Math.abs(Math.round(value)).toLocaleString('en-US')} pts`;

const text = (value: unknown) => String(value ?? '').trim();
const kindOf = (row: any): RewardActivity['kind'] => {
  const raw = `${text(row?.type)} ${text(row?.status)} ${text(row?.direction)}`.toLowerCase();
  if (raw.includes('expire')) return 'expired';
  if (raw.includes('redeem') || raw.includes('debit') || Number(row?.points ?? 0) < 0) return 'redeemed';
  return 'earned';
};
const toActivity = (row: any, index: number): RewardActivity => {
  const kind = kindOf(row);
  const amount = Math.abs(Number(row?.points ?? row?.amount ?? 0)) || 0;
  return {
    id: text(row?.id) || `reward-${index}`,
    title:
      text(row?.title) ||
      (kind === 'earned' ? 'Points earned' : kind === 'expired' ? 'Points expired' : 'Points redeemed'),
    subtitle: text(row?.subtitle),
    points: kind === 'earned' ? amount : -amount,
    kind,
    at: text(row?.created_at) || undefined,
  };
};

/** Points, tier, recent activity and ways to earn. */
export function useRewardsOverview() {
  const query = useQuery({ queryKey: ['rewards-overview'], queryFn: () => userService.getRewardsOverview() });
  const summary = useMemo<RewardSummary>(() => {
    const row = query.data?.summary ?? {};
    return {
      available: Number(row.available_points ?? row.total_points ?? 0) || 0,
      total: Number(row.total_points ?? row.available_points ?? 0) || 0,
      thisMonth: Number(row.points_this_month ?? 0) || 0,
      redeemed: Number(row.points_redeemed ?? 0) || 0,
      expiring: Number(row.points_expiring ?? 0) || 0,
      nextTierTarget: Math.max(1, Number(row.next_tier_target ?? 5000) || 5000),
      tier: text(row.tier) || 'Starter',
    };
  }, [query.data?.summary]);
  const recent = useMemo<RewardActivity[]>(
    () => (Array.isArray(query.data?.recent) ? query.data.recent.map(toActivity) : []),
    [query.data?.recent],
  );
  return {
    summary,
    recent,
    isLoading: query.isLoading,
    isRefetching: query.isRefetching,
    error: query.isError ? extractApiErrorMessage(query.error, 'We couldn’t load your rewards.') : null,
    refetch: query.refetch,
  };
}

/** Missions to complete and partner boosts. */
export function useRewardsEarn() {
  const query = useQuery({ queryKey: ['rewards-earn'], queryFn: () => userService.getRewardsEarnData() });
  const missions = useMemo<Mission[]>(
    () =>
      (Array.isArray(query.data?.missions) ? query.data.missions : []).map((row: any, index: number) => ({
        id: text(row?.id) || `mission-${index}`,
        title: text(row?.title) || 'Mission',
        // The server appends " - 120 pts" to subtitles; the points show on their own.
        subtitle: text(row?.subtitle).replace(/\s*[-–]\s*\d[\d,]*\s*pts?\s*$/i, ''),
        icon: text(row?.icon) || 'star-outline',
        points: Number(row?.points ?? 0) || 0,
        progress: Math.max(0, Math.min(1, Number(row?.progress ?? 0) || 0)),
      })),
    [query.data?.missions],
  );
  const boosts = useMemo<Boost[]>(
    () =>
      (Array.isArray(query.data?.boosts) ? query.data.boosts : []).map((row: any, index: number) => ({
        id: text(row?.id) || `boost-${index}`,
        title: text(row?.title) || 'Boost',
        subtitle: text(row?.subtitle),
        icon: text(row?.icon) || 'flash-outline',
      })),
    [query.data?.boosts],
  );
  return {
    missions,
    boosts,
    isLoading: query.isLoading,
    error: query.isError ? extractApiErrorMessage(query.error, 'We couldn’t load ways to earn.') : null,
    refetch: query.refetch,
  };
}

/** What points can be turned into, and at what rate. */
export function useRewardsRedeem() {
  const query = useQuery({ queryKey: ['rewards-redeem'], queryFn: () => userService.getRewardsRedeemCatalog() });
  const data = query.data ?? {};
  const options = useMemo<RedeemOption[]>(
    () =>
      (Array.isArray(data.options) ? data.options : []).map((row: any, index: number) => ({
        id: text(row?.id) || `redeem-${index}`,
        title: text(row?.title) || 'Reward',
        subtitle: text(row?.subtitle),
        points: Number(row?.points ?? 0) || 0,
        value: text(row?.value),
        eligible: Boolean(row?.eligible ?? false),
      })),
    [data.options],
  );
  const policy = useMemo<RedeemPolicy>(() => {
    const row = data.policy ?? {};
    return {
      canRedeem: Boolean(row.can_redeem ?? false),
      blockedReason: typeof row.blocked_reason === 'string' ? row.blocked_reason : null,
      min: Number(row.min_points_per_redeem ?? 100) || 100,
      max: Number(row.max_points_per_redeem ?? 5000) || 5000,
      dailyLeft: Number(row.daily_remaining_points ?? 0) || 0,
    };
  }, [data.policy]);
  return {
    available: Number(data.available_points ?? 0) || 0,
    currency: text(data.currency).toUpperCase() || 'USD',
    ratePerPoint: Number(data.rate_per_point ?? data.rate ?? 0) || 0,
    options,
    policy,
    isLoading: query.isLoading,
    error: query.isError ? extractApiErrorMessage(query.error, 'We couldn’t load ways to redeem.') : null,
    refetch: query.refetch,
  };
}

/** Every point earned, redeemed or expired. */
export function useRewardsHistory() {
  const query = useQuery({ queryKey: ['rewards-history'], queryFn: () => userService.getRewardsHistory() });
  const items = useMemo<RewardActivity[]>(
    () => extractList<any>(query.data, 'histories').map(toActivity),
    [query.data],
  );
  return {
    items,
    isLoading: query.isLoading,
    isRefetching: query.isRefetching,
    error: query.isError ? extractApiErrorMessage(query.error, 'We couldn’t load your points history.') : null,
    refetch: query.refetch,
  };
}
