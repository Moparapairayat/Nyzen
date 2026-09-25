import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import {
  DetailCard,
  PageHeader,
  ReceiptActions,
  buildSuccessDetails,
  fonts,
  radius,
  spacing,
} from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatMoney, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';
import { type BankDraft, maskAccount } from './bankTransferCatalog';
import { OTHER_CORRIDOR, corridorFor, countryOf } from './corridors';

type Stage = 'review' | 'sending' | 'arrived' | 'failed' | 'cancelled';
type Step = { label: string; description: string; state: 'done' | 'active' | 'todo' };

const text = (value: unknown) => String(value ?? '').trim();

/** Where a transfer stands, from its status words. */
function stageOf(status: string): Stage {
  const value = status.toLowerCase();
  if (/cancel/.test(value)) return 'cancelled';
  if (/fail|reject|return/.test(value)) return 'failed';
  if (/complet|success|paid|settled|arriv/.test(value)) return 'arrived';
  if (/process|sent|transit|release/.test(value)) return 'sending';
  return 'review';
}

const STAGE_LOOK: Record<
  Stage,
  { label: string; icon: AppIconName; tone: 'primary' | 'success' | 'danger' | 'muted' }
> = {
  review: { label: 'Being checked', icon: 'clock', tone: 'primary' },
  sending: { label: 'On its way', icon: 'send', tone: 'primary' },
  arrived: { label: 'Arrived', icon: 'checkCircle', tone: 'success' },
  failed: { label: 'Didn’t go through', icon: 'closeCircle', tone: 'danger' },
  cancelled: { label: 'Cancelled', icon: 'closeCircle', tone: 'muted' },
};

/** The server's steps when it sends them, else steps worked out from the status. */
function stepsFor(raw: unknown, stage: Stage, bank: string): Step[] {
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
  const order: Stage[] = ['review', 'sending', 'arrived'];
  const at = order.indexOf(stage);
  const labels = [
    ['Sent from NyZen', 'Your balance was charged.'],
    ['Checked', 'Every bank transfer is checked before release.'],
    [`With ${bank}`, 'The bank is crediting the account.'],
    ['Arrived', 'The money is in their account.'],
  ];
  return labels.map(([label, description], index) => ({
    label,
    description,
    state: index === 0 || index <= at ? 'done' : index === at + 1 ? 'active' : 'todo',
  }));
}

/** Follow a bank transfer: where it is, when it lands, proof it was sent, and a way to stop it early. */
export function BankTransferTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = (route.params ?? {}) as Record<string, any>;
  const reference = text(params.reference ?? params.id ?? params.transfer?.reference);
  const [cancelling, setCancelling] = useState(false);
  const [copied, setCopied] = useState(false);

  const detailsQuery = useQuery({
    queryKey: ['bank-transfer-details', reference],
    queryFn: () => userService.getBankTransferDetails(reference),
    enabled: Boolean(reference),
    // Keep it fresh while it's still moving.
    refetchInterval: (query) => {
      const status = text((query.state.data as any)?.transfer?.status ?? '');
      return ['review', 'sending'].includes(stageOf(status)) ? 15_000 : false;
    },
  });

  const transfer = useMemo(() => {
    const live = detailsQuery.data?.transfer;
    return live && typeof live === 'object' && Object.keys(live).length ? live : (params.transfer ?? {});
  }, [detailsQuery.data?.transfer, params.transfer]);

  const stage = stageOf(text(transfer.status ?? transfer.status_text ?? 'pending'));
  const look = STAGE_LOOK[stage];
  const toneColor =
    look.tone === 'success'
      ? colors.success
      : look.tone === 'danger'
        ? colors.danger
        : look.tone === 'muted'
          ? colors.muted
          : colors.primary;
  const source = text(transfer.source_currency ?? transfer.currency ?? getActiveCurrency()).toUpperCase();
  const payout = text(transfer.payout_currency ?? source).toUpperCase();
  const accountNumber = text(transfer.account_number ?? transfer.masked_account_number);
  const country = countryOf(text(transfer.country_code).toUpperCase() || undefined, accountNumber);
  const corridor = corridorFor(country) ?? OTHER_CORRIDOR;
  const bank = text(transfer.bank_name) || 'their bank';
  const received = Number(transfer.recipient_gets ?? transfer.payout_amount ?? transfer.amount ?? 0);
  const paid = Number(transfer.source_total_debit ?? transfer.total_amount ?? 0);
  const fee = Number(transfer.fee ?? transfer.source_fee ?? 0);
  const uetr = text(transfer.uetr ?? transfer.swift_uetr);
  const canCancel = stage === 'review' && (transfer.can_cancel === undefined ? true : Boolean(transfer.can_cancel));
  const steps = stepsFor(transfer.timeline, stage, bank);
  const eta = text(transfer.estimated_arrival ?? transfer.settlement_eta);

  const rows = [
    ...(reference ? [{ label: 'Reference', value: reference }] : []),
    { label: 'Route', value: text(transfer.transfer_type_label ?? transfer.rail) || 'Bank transfer' },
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
      method: text(transfer.transfer_type_label ?? transfer.rail) || 'Bank transfer',
      transactionType: 'Bank transfer',
      status: look.label,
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

  const cancel = () =>
    Alert.alert('Cancel this transfer?', 'It hasn’t left NyZen yet, so the full amount goes back to your balance.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel transfer',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            await userService.cancelBankTransfer(reference);
            haptics.success();
            await Promise.all([
              detailsQuery.refetch(),
              queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }),
            ]);
          } catch (error) {
            haptics.error();
            Alert.alert(
              'Couldn’t cancel',
              extractApiErrorMessage(error, 'It may already be on its way. Please try again.'),
            );
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);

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

  const copyUetr = async () => {
    try {
      await Clipboard.setStringAsync(uetr);
      haptics.select();
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable: the code is on screen to copy by hand.
    }
  };

  if (!reference && !Object.keys(transfer).length) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Transfer" onBack={() => navigation.goBack()} />
        <Text style={styles.empty}>We couldn’t find this transfer.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader title="Track transfer" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={detailsQuery.isRefetching} onRefresh={() => void detailsQuery.refetch()} />
        }
      >
        {detailsQuery.isLoading && !Object.keys(transfer).length ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : (
          <>
            <View style={styles.hero}>
              <View style={[styles.status, { backgroundColor: `${toneColor}1F` }]}>
                <AppIcon name={look.icon} size={14} color={toneColor} weight="fill" />
                <Text style={[styles.statusText, { color: toneColor }]}>{look.label}</Text>
              </View>
              <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
                {formatMoney(received, payout)}
              </Text>
              <Text style={styles.to} numberOfLines={1}>
                {corridor.flag} {text(transfer.account_name) || 'Recipient'} · {maskAccount(accountNumber)}
              </Text>
              {stage === 'review' || stage === 'sending' ? (
                <Text style={styles.eta}>{eta ? `Expected ${eta}` : 'We’ll let you know the moment it lands.'}</Text>
              ) : null}
            </View>

            {stage === 'failed' || stage === 'cancelled' ? (
              <View style={styles.problem}>
                <AppIcon name="info" size={18} color={toneColor} />
                <Text style={styles.problemText}>
                  {stage === 'cancelled'
                    ? 'This transfer was cancelled. The money is back in your balance.'
                    : text(transfer.failure_reason) ||
                      'Their bank sent it back. The money is back in your balance; check the details and try again.'}
                </Text>
              </View>
            ) : (
              <View style={styles.card}>
                {steps.map((step, index) => (
                  <View key={`${step.label}-${index}`} style={styles.step}>
                    <View style={styles.rail}>
                      <View
                        style={[
                          styles.dot,
                          step.state === 'done' && styles.dotDone,
                          step.state === 'active' && styles.dotActive,
                        ]}
                      >
                        {step.state === 'done' ? (
                          <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" />
                        ) : step.state === 'active' ? (
                          <View style={styles.pulse} />
                        ) : null}
                      </View>
                      {index < steps.length - 1 ? (
                        <View style={[styles.line, step.state === 'done' && styles.lineDone]} />
                      ) : null}
                    </View>
                    <View style={styles.stepText}>
                      <Text style={[styles.stepLabel, step.state === 'todo' && styles.stepTodo]}>{step.label}</Text>
                      {step.state !== 'todo' && step.description ? (
                        <Text style={styles.stepBody}>{step.description}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {uetr ? (
              <Pressable style={styles.uetr} onPress={() => void copyUetr()} accessibilityRole="button">
                <View style={styles.flex}>
                  <Text style={styles.uetrLabel}>SWIFT tracking number (UETR)</Text>
                  <Text style={styles.uetrValue} numberOfLines={1}>
                    {uetr}
                  </Text>
                  <Text style={styles.uetrHint}>Their bank can use this to find the payment.</Text>
                </View>
                <AppIcon name={copied ? 'check' : 'copy'} size={18} color={colors.primary} />
              </Pressable>
            ) : null}

            <DetailCard style={styles.gap} rows={rows} />

            <View style={styles.actions}>
              <View style={styles.flex}>
                <ReceiptActions
                  details={proof}
                  receiptTitle="Proof of payment"
                  filePrefix="nyzen-proof-of-payment"
                  transactionReference={reference}
                  renderTrigger={({ share, busy }) => (
                    <Pressable style={styles.action} onPress={share} disabled={busy} accessibilityRole="button">
                      <AppIcon name="share" size={20} color={colors.primary} />
                      <Text style={styles.actionText}>{busy ? 'Preparing…' : 'Proof of payment'}</Text>
                    </Pressable>
                  )}
                />
              </View>
              <Pressable style={styles.action} onPress={sendAgain} accessibilityRole="button">
                <AppIcon name="send" size={20} color={colors.primary} />
                <Text style={styles.actionText}>Send again</Text>
              </Pressable>
              <Pressable
                style={styles.action}
                onPress={() =>
                  navigation.navigate('NewTicketScreen', {
                    subject: `Bank transfer ${reference}`,
                    message: `I need help with my bank transfer ${reference}.`,
                  })
                }
                accessibilityRole="button"
              >
                <AppIcon name="chat" size={20} color={colors.primary} />
                <Text style={styles.actionText}>Get help</Text>
              </Pressable>
            </View>

            {canCancel ? (
              <Pressable
                style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
                onPress={cancel}
                disabled={cancelling}
                accessibilityRole="button"
              >
                {cancelling ? (
                  <ActivityIndicator color={colors.danger} />
                ) : (
                  <Text style={styles.cancelText}>Cancel transfer</Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    loading: {
      marginTop: spacing.xl,
    },
    empty: {
      margin: spacing.l,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    pressed: {
      opacity: 0.85,
    },
    gap: {
      marginTop: spacing.m,
    },
    hero: {
      alignItems: 'center',
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 30,
      borderRadius: 15,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    amount: {
      marginTop: spacing.s + 4,
      fontSize: 38,
      lineHeight: 46,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    to: {
      marginTop: 4,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    eta: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    problem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 2,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    problemText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    card: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    rail: {
      width: 22,
      alignItems: 'center',
    },
    dot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    dotDone: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    dotActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    pulse: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    line: {
      flex: 1,
      width: 2,
      minHeight: 18,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    lineDone: {
      backgroundColor: colors.success,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.s + 6,
    },
    stepLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTodo: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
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
    actions: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    action: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    cancel: {
      marginTop: spacing.l,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 25,
      borderWidth: 1.5,
      borderColor: colors.danger,
    },
    cancelText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.danger,
    },
  });
