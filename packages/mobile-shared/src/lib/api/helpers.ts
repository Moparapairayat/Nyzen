import type { ApiResponse, Paginated } from './types';

export function getApiMessage(message?: ApiResponse['message']): string | undefined {
  if (!message) return undefined;
  if (Array.isArray(message)) return message[0];
  const firstKey = Object.keys(message)[0];
  if (!firstKey) return undefined;
  const value = message[firstKey];
  return Array.isArray(value) ? value[0] : String(value);
}

export function ensureSuccess<T>(response: ApiResponse<T>): ApiResponse<T> {
  if (response.status !== 'success') {
    const error = new Error(getApiMessage(response.message) ?? 'Request failed') as Error & {
      response?: ApiResponse<T>;
    };
    error.response = response;
    throw error;
  }
  return response;
}

export function unwrapData<T>(response: ApiResponse<T>): T | undefined {
  return response.data;
}

export function extractList<T>(data: any, key: string): T[] {
  if (!data || typeof data !== 'object') return [];
  const container = data[key];
  if (Array.isArray(container)) return container as T[];
  if (container && Array.isArray((container as Paginated<T>).data)) return (container as Paginated<T>).data;
  return [];
}

function getFirstString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) return item;
      if (item && typeof item === 'object') {
        const nested = getFirstString(item);
        if (nested) return nested;
      }
    }
  }
  if (value && typeof value === 'object') {
    for (const nestedValue of Object.values(value as Record<string, unknown>)) {
      const nested = getFirstString(nestedValue);
      if (nested) return nested;
    }
  }
  return undefined;
}

export function extractApiErrorMessage(error: unknown, fallback = 'Request failed'): string {
  const maybe = error as any;
  const payloadMessage = maybe?.response?.data?.message;
  const payloadError = maybe?.response?.data?.error;

  const message =
    getFirstString(payloadMessage) ??
    getFirstString(payloadError) ??
    (typeof maybe?.message === 'string' ? maybe.message : undefined);

  const normalized = typeof message === 'string' ? message.trim() : '';
  // Ignore broken one-letter transport messages like "a" and show the safer fallback instead.
  return normalized.length >= 3 ? normalized : fallback;
}

export function extractApiErrorReasonCode(error: unknown): string | undefined {
  const maybe = error as any;
  const direct = maybe?.response?.data?.reason_code;
  if (typeof direct === 'string' && direct.trim()) return direct.trim().toUpperCase();

  const nested = maybe?.response?.data?.meta?.reason_code;
  if (typeof nested === 'string' && nested.trim()) return nested.trim().toUpperCase();

  return undefined;
}

export function extractSendMoneyApiErrorMessage(
  error: unknown,
  fallback = 'Transfer failed. Please try again.',
): string {
  const reasonCode = extractApiErrorReasonCode(error);
  if (reasonCode) {
    const mapped: Record<string, string> = {
      INSUFFICIENT_BALANCE: 'Insufficient balance for this transfer.',
      TRANSFER_SAFETY_CONFIRMATION_REQUIRED: 'Please confirm recipient details before sending.',
      TRANSFER_SINGLE_LIMIT_EXCEEDED: 'Amount exceeds single transfer limit. Try a smaller amount.',
      TRANSFER_DAILY_LIMIT_EXCEEDED: 'Daily transfer amount limit reached. Try again later.',
      TRANSFER_DAILY_COUNT_LIMIT: 'Daily transfer count limit reached. Try again tomorrow.',
      TRANSFER_NEW_RECIPIENT_LIMIT: 'New recipient limit exceeded. Send a smaller first transfer.',
      TRANSFER_COOLDOWN_ACTIVE: 'Too many transfers in a short time. Please wait and retry.',
      BIOMETRIC_NOT_ENABLED: 'Biometric authentication is not enabled for your account.',
      AUTHORIZATION_REQUIRED: 'Authorization is required to continue this transfer.',
    };
    if (mapped[reasonCode]) {
      return mapped[reasonCode];
    }
  }

  return extractApiErrorMessage(error, fallback);
}

type CardErrorContext =
  | 'create'
  | 'list'
  | 'details'
  | 'fund'
  | 'withdraw'
  | 'controls'
  | 'cancel'
  | 'confidential'
  | 'upgrade'
  | 'transactions'
  | 'sync';

function includesAny(text: string, patterns: string[]): boolean {
  return patterns.some((pattern) => text.includes(pattern));
}

export function extractCardApiErrorMessage(error: unknown, context: CardErrorContext, fallback?: string): string {
  const defaults: Record<CardErrorContext, string> = {
    create: 'Unable to create virtual card right now.',
    list: 'Failed to load virtual cards.',
    details: 'Failed to load card details.',
    fund: 'Unable to add fund right now.',
    withdraw: 'Unable to withdraw right now.',
    controls: 'Unable to update card controls right now.',
    cancel: 'Unable to cancel card right now.',
    confidential: 'Failed to verify PIN for card details.',
    upgrade: 'Unable to ask for a higher limit right now.',
    transactions: 'Failed to load card transactions.',
    sync: 'Unable to sync with Strowallet right now.',
  };

  const raw = extractApiErrorMessage(error, fallback ?? defaults[context]);
  const normalized = raw.toLowerCase();

  if (includesAny(normalized, ['network request failed', 'failed to fetch', 'connection refused'])) {
    return 'Network issue: unable to reach backend. Check internet and API URL.';
  }
  if (
    includesAny(normalized, ['kyc must be approved', 'kyc']) &&
    includesAny(normalized, ['approved', 'verification'])
  ) {
    return 'KYC is not approved yet. Complete KYC verification first.';
  }
  if (includesAny(normalized, ['strowallet provider is disabled', 'provider is not set to strowallet'])) {
    return 'Card provider is disabled from admin panel. Contact support.';
  }
  if (includesAny(normalized, ['api keys are not configured', 'endpoint configuration is incomplete'])) {
    return 'Card provider configuration is incomplete. Try again later.';
  }
  if (includesAny(normalized, ['insufficient wallet balance'])) {
    return 'Insufficient wallet balance for card funding.';
  }
  if (includesAny(normalized, ['insufficient card balance'])) {
    return 'Insufficient card balance for withdrawal.';
  }
  if (includesAny(normalized, ['invalid transaction pin', 'invalid pin'])) {
    return 'Incorrect transaction PIN. Please try again.';
  }
  if (includesAny(normalized, ['transaction pin is not set'])) {
    return 'Set your transaction PIN first from security settings.';
  }
  if (includesAny(normalized, ['provider card reference is missing', 'card id'])) {
    return 'Card reference is missing. Refresh the card and retry.';
  }
  if (includesAny(normalized, ['canceled card cannot', 'cancelled card cannot'])) {
    return 'This card is canceled and cannot be updated.';
  }
  if (includesAny(normalized, ['did not return a card id'])) {
    return 'Provider did not return a card ID. Please retry.';
  }

  return raw;
}
