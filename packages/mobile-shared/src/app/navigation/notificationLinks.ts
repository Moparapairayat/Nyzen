import { createNavigationContainerRef } from '@react-navigation/native';
import { payLinkSlug } from '../../features/payment-links/linkKit';

/** The app's navigator, reachable from outside screens (e.g. when a push notification is tapped). */
export const navigationRef = createNavigationContainerRef<any>();

type Link = { screen: string; params?: Record<string, any> };

// Screens a notification may open. Anything else is ignored rather than guessed.
const LINKABLE = new Set([
  'StatementScreen',
  'TransactionDetailsScreen',
  'TransactionHistoryScreen',
  'RequestMoneyHistoryScreen',
  'RequestMoneyApproveScreen',
  'SingleCardsScreen',
  'MyQrCodeScreen',
  'NotificationScreen',
  'AccountDetailsScreen',
  'CurrencyBalanceScreen',
  'PaymentLinksScreen',
  'PaymentLinkDetailsScreen',
  'PayLinkScreen',
  'DashboardScreen',
  'SecurityScreen',
  'PrivacyScreen',
  'KycScreen',
]);

let pending: Link | null = null;

/** Where a notification without an explicit screen most likely belongs, from what it carries. */
function derivedLink(data: Record<string, any>): Link | null {
  const type = String(data.type ?? '').toLowerCase();
  if (type === 'request_received') return { screen: 'RequestMoneyHistoryScreen', params: { tab: 'received' } };
  if (type.startsWith('request_')) return { screen: 'RequestMoneyHistoryScreen', params: { tab: 'sent' } };
  if (type.startsWith('statement')) return { screen: 'StatementScreen' };
  if (type.startsWith('payment_link')) {
    const id = String(data.payment_link_id ?? data.link_id ?? '').trim();
    return id ? { screen: 'PaymentLinkDetailsScreen', params: { id } } : { screen: 'PaymentLinksScreen' };
  }
  if (type.startsWith('account_details')) {
    const code = String(data.currency ?? data.code ?? 'USD').toUpperCase();
    return { screen: 'AccountDetailsScreen', params: { code } };
  }
  const cardId = String(data.card_id ?? data.virtual_card_id ?? '').trim();
  if (cardId) return { screen: 'SingleCardsScreen', params: { cardId } };
  const reference = String(data.reference ?? data.tx_ref ?? data.transaction_reference ?? '').trim();
  if (reference)
    return { screen: 'TransactionDetailsScreen', params: { txReference: reference, preferRemoteDetails: true } };
  return null;
}

/** Reads the screen a notification points at, from its meta or push data. */
export function linkFromMeta(meta: unknown): Link | null {
  if (!meta || typeof meta !== 'object') return null;
  const data = meta as Record<string, any>;
  const screen = String(data.screen ?? data.action_screen ?? '').trim();
  if (!screen) return derivedLink(data);
  if (!LINKABLE.has(screen)) return null;
  let params = data.params ?? data.action_params;
  if (typeof params === 'string') {
    try {
      params = JSON.parse(params);
    } catch {
      params = undefined;
    }
  }
  return { screen, params: params && typeof params === 'object' ? params : undefined };
}

/**
 * Opens the screen a notification points at. If the app is still starting (or signing in),
 * the link waits and opens once the signed-in screens are ready.
 */
export function openNotificationLink(meta: unknown): boolean {
  const link = linkFromMeta(meta);
  if (!link) return false;
  if (navigationRef.isReady() && canOpen(link.screen)) {
    go(link);
    return true;
  }
  pending = link;
  return true;
}

function canOpen(screen: string) {
  try {
    const state = navigationRef.getRootState();
    return Boolean(state?.routeNames?.includes('App')) && Boolean(screen);
  } catch {
    return false;
  }
}

/**
 * Opens a nyzen.one address tapped outside the app (a payment link in a chat, say). Only
 * addresses the app has a screen for are followed; the rest are left to the browser.
 */
export function openWebLink(url: string | null | undefined): boolean {
  const slug = payLinkSlug(String(url ?? ''));
  if (slug) return openNotificationLink({ screen: 'PayLinkScreen', params: { slug } });
  const place = openLinkPlace(String(url ?? ''));
  return place ? openNotificationLink(place) : false;
}

/**
 * The screen behind a nyzen.one/open/... address, the buttons in NyZen emails
 * (also nyzen://open/...). Unknown places open nothing.
 */
export function openLinkPlace(url: string): Link | null {
  const match = url.trim().match(/^(?:nyzen:\/\/open|(?:https?:\/\/)?(?:www\.)?nyzen\.one\/open)(?:\/([^?#]*))?/i);
  if (!match) return null;
  const [place = 'home', id = ''] = (match[1] ?? '').split('/').filter(Boolean).map(decodeURIComponent);
  switch (place) {
    case 'home':
      return { screen: 'DashboardScreen' };
    case 'cards':
      return id ? { screen: 'SingleCardsScreen', params: { cardId: id } } : { screen: 'DashboardScreen', params: { tab: 'Cards' } };
    case 'account-details':
      return { screen: 'AccountDetailsScreen', params: { code: (id || 'USD').toUpperCase() } };
    case 'transactions':
      return id
        ? { screen: 'TransactionDetailsScreen', params: { txReference: id, preferRemoteDetails: true } }
        : { screen: 'TransactionHistoryScreen' };
    case 'requests':
      return { screen: 'RequestMoneyHistoryScreen', params: { tab: id === 'received' ? 'received' : 'sent' } };
    case 'statements':
      return { screen: 'StatementScreen' };
    case 'security':
      return { screen: 'SecurityScreen' };
    case 'privacy':
      return { screen: 'PrivacyScreen' };
    case 'verify':
      return { screen: 'KycScreen' };
    default:
      return null;
  }
}

/** Called when the navigator is ready or changes: opens a link that arrived too early. */
export function flushNotificationLink() {
  if (!pending || !navigationRef.isReady() || !canOpen(pending.screen)) return;
  const link = pending;
  pending = null;
  // Let the signed-in stack mount first.
  setTimeout(() => go(link), 250);
}

// The linked screens live in the signed-in stack, so the route goes through it.
function go(link: Link) {
  navigationRef.navigate('App', { screen: link.screen, params: { ...(link.params ?? {}), at: Date.now() } });
}
