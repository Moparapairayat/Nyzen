/** Where an identity check stands, as the verification screens show it. */
export type DiditScreenStatus =
  'APPROVED' | 'PENDING_REVIEW' | 'STARTED' | 'CREATED' | 'REJECTED' | 'FAILED' | 'CANCELED' | 'NOT_STARTED';

export type DiditResolution = {
  code?: string | null;
  en?: string | null;
  bn?: string | null;
  tips?: string[];
};

export type KycResult = {
  status: DiditScreenStatus;
  reason: string | null;
  resolution: DiditResolution | null;
  canRetry: boolean;
};

function normalizeDiditStatus(status: unknown): string {
  return String(status ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function toDiditScreenStatus(rawStatus: unknown): DiditScreenStatus {
  const status = normalizeDiditStatus(rawStatus);
  if (['approved', 'verified', 'success', 'completed'].includes(status)) return 'APPROVED';
  if (['declined', 'rejected'].includes(status)) return 'REJECTED';
  if (['failed'].includes(status)) return 'FAILED';
  if (['abandoned', 'canceled', 'cancelled', 'expired'].includes(status)) return 'CANCELED';
  if (['started'].includes(status)) return 'STARTED';
  if (['created', 'not started', 'session created'].includes(status)) return 'CREATED';
  if (['pending', 'in review', 'inreview', 'submitted', 'processing', 'escalated'].includes(status)) {
    return 'PENDING_REVIEW';
  }
  return 'NOT_STARTED';
}

export function isTerminalDiditStatus(status: DiditScreenStatus): boolean {
  return status === 'APPROVED' || status === 'REJECTED' || status === 'FAILED' || status === 'CANCELED';
}

/** Reads the verification session answer the server gives, however it words it. */
export function readKycResult(response: Record<string, any> | null | undefined): KycResult {
  const didit = response?.didit ?? {};
  const decision = response?.decision ?? didit?.decision;
  const providerStatus = response?.provider_status ?? didit?.provider_status;
  const lifecycleStatus = didit?.status ?? response?.kyc_status;
  const resolution: DiditResolution | null =
    didit?.resolution && typeof didit.resolution === 'object' ? didit.resolution : null;
  return {
    status: toDiditScreenStatus(lifecycleStatus || decision || providerStatus),
    reason: resolution?.en ?? resolution?.bn ?? didit?.reason ?? response?.reason ?? null,
    resolution,
    canRetry: Boolean(didit?.can_retry),
  };
}
