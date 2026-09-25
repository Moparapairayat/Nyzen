import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const paymentLinksApi = {
  /** The payment links you have made, newest first. */
  getPaymentLinks(params?: { status?: string; page?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.paymentLinks, { requiresAuth: true, params });
  },
  /** One payment link with the payments made through it. */
  getPaymentLink(id: string) {
    return backendGet<Record<string, any>>(`${UI_ROUTES.user.paymentLinks}/${encodeURIComponent(id)}`, {
      requiresAuth: true,
    });
  },
  /** A shareable link anyone can pay through, in the app or on the web. */
  createPaymentLink(body: {
    amount?: number;
    currency: string;
    note: string;
    reusable: boolean;
    expires_in_days?: number;
  }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.paymentLinks, { requiresAuth: true, body });
  },
  /** What a payment link asks for, seen by the person paying it. */
  getPayLink(slug: string) {
    return backendGet<Record<string, any>>(`${UI_ROUTES.user.payLinks}/${encodeURIComponent(slug)}`, {
      requiresAuth: true,
    });
  },
  /** Pays a payment link from your wallet. */
  payPayLink(slug: string, body: { amount?: number; pin: string }) {
    return backendPost<Record<string, any>>(`${UI_ROUTES.user.payLinks}/${encodeURIComponent(slug)}/pay`, {
      requiresAuth: true,
      body,
    });
  },
  /** Stops a payment link from taking any more payments. */
  deactivatePaymentLink(id: string) {
    return backendPost<Record<string, any>>(`${UI_ROUTES.user.paymentLinks}/${encodeURIComponent(id)}/deactivate`, {
      requiresAuth: true,
      body: {},
    });
  },
};
