import { type DemoResult, type DemoRoutes, type RequestConfig, ok, toNumber } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.benefits.coupons) {
    return ok({
      coupons: [
        {
          id: 'coupon-1',
          code: 'SAVE10',
          coupon_code: 'SAVE10',
          title: 'Everyday Payment Saver',
          description: 'Use this coupon on eligible wallet payments.',
          badge: '10% Off',
          category: 'Payments',
          reward: 'Save up to USD 5 on wallet payments.',
          channel: 'Wallet payment',
          minSpend: 'Min spend: 20.00',
          min_amount: 20,
          status: 'Active',
          can_use: true,
          saved: false,
          redeem_count: 0,
          color: '#007A6C',
          expires: 'Available now',
        },
      ],
      meta: {
        summary: { all: 1, active: 1, expiring: 0, expired: 0, saved: 0, used: 0, ready_to_use: 1 },
        categories: ['Payments'],
      },
      recent_activity: [],
    });
  }
  if (path.startsWith('/benefits/coupons/')) {
    const couponId = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({
      coupon: {
        id: couponId,
        code: 'SAVE10',
        coupon_code: 'SAVE10',
        title: 'Everyday Payment Saver',
        description: 'Use this coupon on eligible wallet payments.',
        badge: '10% Off',
        category: 'Payments',
        reward: 'Save up to USD 5 on wallet payments.',
        channel: 'Wallet payment',
        minSpend: 'Min spend: 20.00',
        min_amount: 20,
        status: 'Active',
        can_use: true,
        saved: false,
        redeem_count: 0,
        color: '#007A6C',
        expires: 'Available now',
      },
    });
  }
  if (path === UI_ROUTES.benefits.rewardsOverview) {
    return ok({
      summary: {
        total_points: 1240,
        available_points: 1240,
        points_this_month: 320,
        points_redeemed: 180,
        points_expiring: 120,
        next_tier_target: 5000,
        tier: 'Starter',
      },
      recent: [
        {
          id: 'rw-1',
          title: 'Bill Pay Reward',
          subtitle: 'Earned from a successful utility payment.',
          points: 40,
          type: 'earned',
        },
        {
          id: 'rw-2',
          title: 'Wallet Cashback',
          subtitle: 'Redeemed points to wallet cashback.',
          points: -100,
          type: 'redeemed',
        },
      ],
      ways_to_earn: [
        {
          id: 'mission-1',
          title: 'Pay 3 bills',
          subtitle: 'Complete three bill payments - 120 pts',
          icon: 'receipt-outline',
          points: 120,
        },
        {
          id: 'mission-2',
          title: 'Send your first transfer',
          subtitle: 'Complete one successful transfer - 50 pts',
          icon: 'swap-horizontal-outline',
          points: 50,
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsHistory) {
    return ok({
      histories: [
        {
          id: 'rh-1',
          title: 'Bill Pay Reward',
          subtitle: 'Reward points posted to your balance.',
          points: 40,
          status: 'Earned',
          direction: 'credit',
          type: 'rewards_earn',
          created_at: '2026-03-10T10:15:00Z',
        },
        {
          id: 'rh-2',
          title: 'Rewards redeemed',
          subtitle: 'Points were redeemed for wallet cashback.',
          points: -100,
          status: 'Redeemed',
          direction: 'debit',
          type: 'rewards_redeem',
          created_at: '2026-03-09T08:10:00Z',
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsRedeem) {
    return ok({
      available_points: 1240,
      currency: 'USD',
      rate: 0.01,
      rate_per_point: 0.01,
      rate_per_100_points: 1,
      rate_label: '100 points = 1.00 USD',
      policy: {
        can_redeem: true,
        blocked_reason: null,
        min_points_per_redeem: 100,
        max_points_per_redeem: 5000,
        daily_remaining_points: 10000,
      },
      options: [
        {
          id: 'redeem-1',
          title: 'Wallet Cashback',
          subtitle: 'Instant credit to your wallet balance',
          points: 100,
          value: '1.00 USD',
          eligible: true,
        },
        {
          id: 'redeem-2',
          title: 'Boosted Cashback',
          subtitle: 'Higher credit for larger redemption',
          points: 500,
          value: '5.00 USD',
          eligible: true,
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsEarn) {
    return ok({
      missions: [
        {
          id: 'mission-1',
          title: 'Pay 3 bills',
          subtitle: 'Complete three successful bill payments - 120 pts',
          progress: 0.67,
          icon: 'receipt-outline',
          points: 120,
        },
        {
          id: 'mission-2',
          title: 'Finish 5 checkouts',
          subtitle: 'Make five successful NyZen payments - 150 pts',
          progress: 0.2,
          icon: 'card-outline',
          points: 150,
        },
      ],
      boosts: [
        {
          id: 'boost-1',
          title: 'Daily Spend',
          subtitle: 'Earn extra points on eligible daily payments.',
          icon: 'flash-outline',
        },
        {
          id: 'boost-2',
          title: 'Gift Card Boost',
          subtitle: 'Boosted rewards on selected gift cards.',
          icon: 'gift-outline',
        },
      ],
      total_progress: 44,
    });
  }

  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.benefits.rewardsRedeemSubmit) {
    return ok({ redeemed: true, points: Math.max(0, toNumber(payload.points, 0)), option_id: payload.option_id });
  }
  if (path.startsWith('/benefits/coupons/') && path.endsWith('/save')) {
    const couponId = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok({
      coupon: {
        id: couponId,
        code: 'SAVE10',
        coupon_code: 'SAVE10',
        title: 'Everyday Payment Saver',
        description: 'Use this coupon on eligible wallet payments.',
        badge: '10% Off',
        category: 'Payments',
        reward: 'Save up to USD 5 on wallet payments.',
        channel: 'Wallet payment',
        minSpend: 'Min spend: 20.00',
        min_amount: 20,
        status: 'Active',
        can_use: true,
        saved: true,
        redeem_count: 0,
        color: '#007A6C',
        expires: 'Available now',
      },
    });
  }
  if (path.startsWith('/benefits/coupons/') && path.endsWith('/apply')) {
    return ok({
      coupon: { id: decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? ''), code: 'SAVE10', discount_amount: 10 },
      preview: Boolean(payload.preview),
      amount: toNumber(payload.amount, 0),
    });
  }
  return undefined;
}

export const rewardsRoutes: DemoRoutes = { get, post };
