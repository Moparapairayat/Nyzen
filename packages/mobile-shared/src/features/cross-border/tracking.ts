import type { AppIconName } from '../../ui/AppIcon';

/** Where a transfer abroad stands, whatever the provider calls it. */
export type TransferStage = 'review' | 'sending' | 'arrived' | 'failed' | 'cancelled';

export type TrackStep = { label: string; description: string; state: 'done' | 'active' | 'todo' };

const text = (value: unknown) => String(value ?? '').trim();

export function stageOf(status: string): TransferStage {
  const value = status.toLowerCase();
  if (/cancel/.test(value)) return 'cancelled';
  if (/fail|reject|return/.test(value)) return 'failed';
  if (/complet|success|paid|settled|arriv/.test(value)) return 'arrived';
  if (/process|sent|transit|release/.test(value)) return 'sending';
  return 'review';
}

/** Still moving, so worth polling. */
export const isInFlight = (stage: TransferStage) => stage === 'review' || stage === 'sending';

export const STAGE_LOOK: Record<
  TransferStage,
  { label: string; icon: AppIconName; tone: 'primary' | 'success' | 'danger' | 'muted' }
> = {
  review: { label: 'Being checked', icon: 'clock', tone: 'primary' },
  sending: { label: 'On its way', icon: 'send', tone: 'primary' },
  arrived: { label: 'Arrived', icon: 'checkCircle', tone: 'success' },
  failed: { label: 'Didn’t go through', icon: 'closeCircle', tone: 'danger' },
  cancelled: { label: 'Cancelled', icon: 'closeCircle', tone: 'muted' },
};

/**
 * The server's steps when it sends them; otherwise four steps worked out from the stage,
 * worded by the caller: sent, checked, with the provider, arrived.
 */
export function stepsFor(raw: unknown, stage: TransferStage, fallback: Array<[string, string]>): TrackStep[] {
  if (Array.isArray(raw) && raw.length) {
    return raw.map((item: any) => {
      const state = text(item?.state).toLowerCase();
      return {
        label: text(item?.label) || 'Update',
        description: [text(item?.description), text(item?.at) ? new Date(item.at).toLocaleString() : '']
          .filter(Boolean)
          .join(' · '),
        state: state === 'done' ? 'done' : state === 'active' ? 'active' : 'todo',
      };
    });
  }
  const at = (['review', 'sending', 'arrived'] as TransferStage[]).indexOf(stage);
  return fallback.map(([label, description], index) => ({
    label,
    description,
    // Once it has arrived every step is done, the last one included.
    state: index === 0 || index <= at || stage === 'arrived' ? 'done' : index === at + 1 ? 'active' : 'todo',
  }));
}
