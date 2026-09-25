import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon } from '../../../ui/AppIcon';
import { buildSuccessDetails, fonts, radius, spacing } from '../../../ui';
import { bankTransferApi } from '../api';
import { formatMoney, getActiveCurrency } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { haptics } from '../../../lib/device/haptics';
import { type BankDraft, maskAccount } from '../bankTransferCatalog';
import { OTHER_CORRIDOR, corridorFor, countryOf } from '../corridors';
import { TransferTrackView } from '../../cross-border/components/TransferTrackView';
import { STAGE_LOOK, isInFlight, stageOf, stepsFor } from '../../cross-border/tracking';

const text = (value: unknown) => String(value ?? '').trim();

/** Follow a bank transfer: where it is, when it lands, proof it was sent, and a way to stop it early. */
export function BankTransferTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = text(params.reference ?? params.id ?? params.transfer?.reference);

  const detailsQuery = useQuery({
    queryKey: ['bank-transfer-details', reference],
    queryFn: () => bankTransferApi.getBankTransferDetails(reference),
    enabled: Boolean(reference),
    // Keep it fresh while it's still moving.
    refetchInterval: (query) =>
      isInFlight(stageOf(text((query.state.data as any)?.transfer?.status ?? ''))) ? 15_000 : false,
  });

  const transfer = useMemo(() => {
    const live = detailsQuery.data?.transfer;
    return live && typeof live === 'object' && Object.keys(live).length ? live : (params.transfer ?? {});
  }, [detailsQuery.data?.transfer, params.transfer]);

  const stage = stageOf(text(transfer.status ?? transfer.status_text ?? 'pending'));
  const source = text(transfer.source_currency ?? transfer.currency ?? getActiveCurrency()).toUpperCase();
  const payout = text(transfer.payout_currency ?? source).toUpperCase();
  const accountNumber = text(transfer.account_number ?? transfer.masked_account_number);
  const country = countryOf(text(transfer.country_code).toUpperCase() || undefined, accountNumber);
  const corridor = corridorFor(country) ?? OTHER_CORRIDOR;
  const bank = text(transfer.bank_name) || 'their bank';
  const route_ = text(transfer.transfer_type_label ?? transfer.rail) || 'Bank transfer';
  const received = Number(transfer.recipient_gets ?? transfer.payout_amount ?? transfer.amount ?? 0);
  const paid = Number(transfer.source_total_debit ?? transfer.total_amount ?? 0);
  const fee = Number(transfer.fee ?? transfer.source_fee ?? 0);
  const uetr = text(transfer.uetr ?? transfer.swift_uetr);
  const eta = text(transfer.estimated_arrival ?? transfer.settlement_eta);

  const rows = [
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
    { label: 'Route', value: route_ },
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
      method: route_,
      transactionType: 'Bank transfer',
      status: STAGE_LOOK[stage].label,
      created_at: transfer.created_at,
      note: transfer.note,
    },
    source,
    [
      { label: 'Recipient', value: text(transfer.account_name) },
      { label: 'Bank', value: bank },
      { label: 'They get', value: formatMoney(received, payout) },
      ...(uetr ? [{ label: 'SWIFT UETR', value: uetr }] : []),
    ],
  );

  const sendAgain = () => {
    const fields: Record<string, string> = {};
    if (/^[A-Z]{2}\d{2}/i.test(accountNumber) && !accountNumber.includes('•'))
      fields.iban = accountNumber.toUpperCase();
    else if (!accountNumber.includes('*') && !accountNumber.includes('•')) fields.account_number = accountNumber;
    const draft: BankDraft = {
      country: corridor.country,
      currency: corridor.currencies.includes(payout) ? payout : corridor.currencies[0],
      recipientType: 'person',
      accountName: text(transfer.account_name),
      fields,
      bankName: text(transfer.bank_name) || undefined,
    };
    navigation.navigate('BankTransferDetailsScreen', { draft });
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
      to={`${corridor.flag} ${text(transfer.account_name) || 'Recipient'} · ${maskAccount(accountNumber)}`}
      eta={eta}
      failure={
        text(transfer.failure_reason) ||
        'Their bank sent it back. The money is back in your balance; check the details and try again.'
      }
      steps={stepsFor(transfer.timeline, stage, [
        ['Sent from NyZen', 'Your balance was charged.'],
        ['Checked', 'Every bank transfer is checked before release.'],
        [`With ${bank}`, 'The bank is crediting the account.'],
        ['Arrived', 'The money is in their account.'],
      ])}
      rows={rows}
      proof={proof}
      extra={uetr ? <UetrCard uetr={uetr} /> : null}
      onSendAgain={sendAgain}
      help={{ subject: `Bank transfer ${reference}`, message: `I need help with my bank transfer ${reference}.` }}
      canCancel={stage === 'review' && (transfer.can_cancel === undefined ? true : Boolean(transfer.can_cancel))}
      cancel={() => bankTransferApi.cancelBankTransfer(reference)}
      afterCancel={() =>
        Promise.all([detailsQuery.refetch(), queryClient.invalidateQueries({ queryKey: ['wallet-summary'] })])
      }
    />
  );
}

/** The SWIFT tracking number, one tap to copy for the recipient's bank. */
function UetrCard({ uetr }: { uetr: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(uetr);
      haptics.select();
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable: the code is on screen to copy by hand.
    }
  };

  return (
    <Pressable style={styles.uetr} onPress={() => void copy()} accessibilityRole="button">
      <View style={styles.flex}>
        <Text style={styles.uetrLabel}>SWIFT tracking number (UETR)</Text>
        <Text style={styles.uetrValue} numberOfLines={1}>
          {uetr}
        </Text>
        <Text style={styles.uetrHint}>Their bank can use this to find the payment.</Text>
      </View>
      <AppIcon name={copied ? 'check' : 'copy'} size={18} color={colors.primary} />
    </Pressable>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    uetr: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    uetrLabel: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    uetrValue: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    uetrHint: {
      marginTop: 2,
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
