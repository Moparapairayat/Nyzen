import { extractApiErrorMessage } from '../api/helpers';
import { userService } from '../api/user';

/** The checkouts that take a promo code. */
export type PromoScope = 'payment' | 'virtual_card' | 'bill_pay' | 'airtime' | 'education_fee';

/** A code the server accepted, and what it takes off. */
export type AppliedPromo = {
  code: string;
  discount: number;
  couponId?: string;
  title?: string;
};

/**
 * Checkouts whose payment API already takes a coupon and charges the discounted amount. The
 * others show the field but turn codes away until the backend applies discounts there too;
 * accepting one before then would promise a saving the charge doesn't give.
 */
const LIVE_SCOPES: PromoScope[] = ['payment'];

export const normalizePromoCode = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);

/**
 * Ask the server what a code is worth on this checkout. Resolves with the saving, or throws an
 * Error whose message can be shown under the field as is.
 */
export async function checkPromoCode(
  scope: PromoScope,
  code: string,
  context: { amount: number; merchant?: string },
): Promise<AppliedPromo> {
  const clean = normalizePromoCode(code);
  if (!clean) throw new Error('Enter a promo code.');
  if (!LIVE_SCOPES.includes(scope)) {
    throw new Error('Promo codes aren’t available for this payment yet.');
  }
  if (!(context.amount > 0)) throw new Error('Enter an amount first.');

  let preview: any;
  try {
    preview = await userService.applyBenefitCoupon(clean, {
      amount: context.amount,
      merchant: context.merchant,
      note: `preview:${clean}`,
      preview: true,
    });
  } catch (error: any) {
    if ((error?.response?.status ?? error?.status) === 404) throw new Error('This code doesn’t exist. Check it and try again.');
    throw new Error(extractApiErrorMessage(error, 'This code can’t be used on this payment.'));
  }

  const discount = Number(preview?.coupon?.discount_amount ?? preview?.coupon_discount ?? 0);
  if (!Number.isFinite(discount) || discount <= 0) {
    throw new Error('This code doesn’t give a discount on this payment.');
  }
  const coupon = preview?.coupon ?? {};
  return {
    code: String(coupon.coupon_code ?? coupon.code ?? clean).toUpperCase(),
    discount: Math.min(discount, context.amount),
    couponId: coupon.id != null ? String(coupon.id) : undefined,
    title: coupon.title ? String(coupon.title) : undefined,
  };
}
