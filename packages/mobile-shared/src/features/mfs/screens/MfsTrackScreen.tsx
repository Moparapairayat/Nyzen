import React, { useMemo } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { buildSuccessDetails } from '../../../ui';
import { mfsApi } from '../api';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import type { MfsDraft } from '../mfsCatalog';
import { corridorOfWallet, nationalNumber, walletCorridorFor } from '../mfsCorridors';
import { TransferTrackView } from '../../cross-border/components/TransferTrackView';
import { STAGE_LOOK, isInFlight, stageOf, stepsFor } from '../../cross-border/tracking';

const text = (value: unknown) => String(value ?? '').trim();

/** Follow a mobile wallet transfer: where it is, proof it was sent, and a way to stop it early. */
export function MfsTrackScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = text(params.reference ?? params.id ?? params.transfer?.reference);

  const detailsQuery = useQuery({
    queryKey: ['mfs-details', reference],
    queryFn: () => mfsApi.getMfsDetails(reference),
    enabled: Boolean(reference),
    // Keep it fresh while it's still moving.
    refetchInterval: (query) =>
      isInFlight(stageOf(text((query.state.data as any)?.mfs?.status ?? ''))) ? 15_000 : false,
  });

  const transfer = useMemo(() => {
    const live = detailsQuery.data?.mfs;
    return live && typeof live === 'object' && Object.keys(live).length ? live : (params.mfs ?? {});
  }, [detailsQuery.data?.mfs, params.mfs]);

  const stage = stageOf(text(transfer.status ?? transfer.status_text ?? 'pending'));
  const source = text(transfer.wallet_debit_currency ?? transfer.source_currency ?? getActiveCurrency()).toUpperCase();
  const payout = text(transfer.payout_currency ?? 'BDT').toUpperCase();
  const walletId = text(transfer.provider_id).toLowerCase();
  const corridor = corridorOfWallet(walletId) ?? walletCorridorFor(text(transfer.country).toUpperCase());
  const walletName = text(transfer.provider_name ?? transfer.provider) || 'the wallet';
  const accountNumber = text(transfer.account_number ?? transfer.masked_account_number);
  const received = Number(transfer.amount ?? transfer.payout_amount ?? 0);
  const paid = Number(transfer.wallet_debit_amount ?? transfer.total_debit ?? 0);
  const fee = Number(transfer.charge ?? transfer.fee ?? 0);
  const eta = text(transfer.estimated_arrival ?? transfer.settlement_eta);

  const rows = [
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
    { label: 'Wallet', value: `${walletName}${corridor ? ` · ${corridor.name}` : ''}` },
    ...(source !== payout && transfer.fx_label ? [{ label: 'Rate', value: text(transfer.fx_label) }] : []),
    ...(paid ? [{ label: 'You paid', value: formatMoney(paid, source) }] : []),
    { label: 'Our fee', value: formatMoney(fee, source), free: fee <= 0 },
    ...(eta && stage !== 'arrived' ? [{ label: 'Expected', value: eta }] : []),
    ...(transfer.created_at ? [{ label: 'Sent', value: new Date(transfer.created_at).toLocaleString() }] : []),
  ];

  const proof = buildSuccessDetails(
    {
      amount: formatMoney(paid || received, source),
      charge: formatMoney(fee, source),
      total_amount: formatMoney(paid || received, source),
      final_amount: formatMoney(received, payout),
      reference,
      account: accountNumber,
      method: walletName,
      transactionType: 'Mobile wallet transfer',
      status: STAGE_LOOK[stage].label,
      created_at: transfer.created_at,
      note: transfer.note,
    },
    source,
    [
      { label: 'Recipient', value: text(transfer.recipient_name) || accountNumber },
      { label: 'Wallet', value: walletName },
      { label: 'They get', value: formatMoney(received, payout) },
    ],
  );

  const sendAgain = () => {
    if (!corridor) return;
    const wallet = corridor.wallets.find((item) => item.id === walletId) ?? corridor.wallets[0];
    const draft: MfsDraft = {
      country: corridor.country,
      walletId: wallet.id,
      address: wallet.address === 'upi' ? accountNumber : nationalNumber(accountNumber, corridor.dialCode),
      recipientName: text(transfer.recipient_name) || undefined,
      purpose: text(transfer.purpose) || undefined,
    };
    navigation.navigate('MfsAmountScreen', { draft });
  };

  return (
    <TransferTrackView
      missing={!reference && !Object.keys(transfer).length}
      loading={detailsQuery.isLoading && !Object.keys(transfer).length}
      refreshing={detailsQuery.isRefetching}
      onRefresh={() => void detailsQuery.refetch()}
      reference={reference}
      stage={stage}
      amount={formatMoney(received, payout)}
      to={`${corridor?.flag ?? ''} ${text(transfer.recipient_name) || accountNumber} · ${walletName}`.trim()}
      eta={eta}
      failure={
        text(transfer.failure_reason) ||
        `${walletName} couldn’t take it. The money is back in your balance; check the number and try again.`
      }
      steps={stepsFor(transfer.timeline, stage, [
        ['Sent from NyZen', 'Your balance was charged.'],
        ['Checked', 'We check it before it’s released.'],
        [`With ${walletName}`, `${walletName} is crediting their wallet.`],
        ['Arrived', 'The money is in their wallet.'],
      ])}
      rows={rows}
      proof={proof}
      onSendAgain={sendAgain}
      help={{
        subject: `Wallet transfer ${reference}`,
        message: `I need help with my ${walletName} transfer ${reference}.`,
      }}
      canCancel={stage === 'review' && (transfer.can_cancel === undefined ? true : Boolean(transfer.can_cancel))}
      cancel={() => mfsApi.cancelMfs(reference)}
      afterCancel={() =>
        Promise.all([detailsQuery.refetch(), queryClient.invalidateQueries({ queryKey: ['wallet-summary'] })])
      }
    />
  );
}
