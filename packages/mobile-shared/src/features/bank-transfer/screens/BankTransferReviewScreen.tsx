import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon } from '../../../ui/AppIcon';
import { PinSheet, ServicePage, fonts, radius, spacing } from '../../../ui';
import { userService } from '../../../lib/api/user';
import { useAuth } from '../../../app/providers/AuthProvider';
import { formatMoney } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { launchTransactionProcessing } from '../../system/transactionProcessing';
import { SlideToConfirm } from '../../send-money/screens/SendMoneyReviewScreen';
import { flagForCurrency } from '../../accounts/accountKit';
import type { BankQuote } from './BankTransferAmountScreen';
import { type BankDraft, accountNumberOf } from '../bankTransferCatalog';
import { TransferSteps } from '../../cross-border/components/TransferSteps';
import { OTHER_CORRIDOR, type Rail, arrivalLabel, corridorFor, groupIban } from '../corridors';

/** Send to a bank, step 4: everything once more, a word of caution for new recipients, then the PIN. */
export function BankTransferReviewScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session, updateSession } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const draft = route.params?.draft as BankDraft;
  const rail = route.params?.rail as Rail;
  const quote = route.params?.quote as BankQuote;
  const source = String(route.params?.source ?? 'USD').toUpperCase();
  const corridor = corridorFor(draft?.country) ?? OTHER_CORRIDOR;
  const payout = String(draft?.currency ?? source).toUpperCase();
  const accountNumber = accountNumberOf(draft?.fields ?? {});
  const [pinOpen, setPinOpen] = useState(false);
  const idempotencyKey = useRef(`bank-transfer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const money = (value: number, code: string) => formatMoney(value, code);
  const firstTime = !draft?.savedId;
  const bankName = draft?.bankName ?? draft?.fields?.bank_name ?? '';

  // Easier to read back: IBANs in groups of four.
  const accountShown = draft?.fields?.iban ? groupIban(accountNumber) : accountNumber;
  const rateText = `1 ${source} = ${(quote?.rate ?? 1).toFixed((quote?.rate ?? 1) >= 10 ? 2 : 4)} ${payout}`;
  const lines: Array<[string, string]> = [
    ...(source !== payout ? ([['Rate', rateText]] as Array<[string, string]>) : []),
    ['Our fee', (quote?.fee ?? 0) > 0 ? money(quote.fee, source) : 'Free'],
    ['Arrives', `${arrivalLabel(rail?.days ?? 1)} · ${rail?.label}`],
  ];
  const extras = [
    draft?.purpose ? `For ${draft.purpose.toLowerCase()}` : '',
    draft?.reference ? `Ref “${draft.reference}”` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const send = (pin: string) => {
    setPinOpen(false);
    launchTransactionProcessing(navigation, {
      title: `Sending to ${corridor.name === 'Another country' ? 'the bank' : corridor.name}`,
      subtitle: `Sending ${money(quote.receive, payout)} to ${draft.accountName}.`,
      accent: colors.primary,
      icon: 'bankAccount',
      summary: { amount: money(quote.receive, payout), name: draft.accountName },
      steps: [
        'Securing the transfer',
        source !== payout ? 'Locking your rate' : 'Checking the account',
        'Sending to the bank',
      ],
      minDurationMs: 1800,
      execute: async () => {
        const response = await userService.createBankTransfer(
          {
            quote_id: quote.id,
            country_code: draft.country,
            bank_name: bankName || undefined,
            account_name: draft.accountName,
            account_number: accountNumber,
            routing_number: draft.fields.routing_number ?? draft.fields.sort_code ?? draft.fields.bsb,
            swift_code: draft.fields.swift_code,
            recipient_type: draft.recipientType,
            details: draft.fields,
            // The amount they get, as priced on the amount step.
            amount: Number(quote.receive.toFixed(2)),
            amount_side: 'receive',
            currency: source,
            payout_currency: payout,
            transfer_type: rail.code,
            rail: rail.code,
            purpose: draft.purpose,
            reference: draft.reference,
            note: draft.note,
            pin,
            save_beneficiary: Boolean(draft.save),
            beneficiary_nickname: draft.nickname,
          },
          idempotencyKey.current,
        );
        const transfer = response?.transfer ?? {};
        const newBalance = response?.wallet?.new_balance;
        if (typeof newBalance === 'number' && session?.user) {
          await updateSession({ user: { ...session.user, balance: newBalance } });
        }
        if (draft.save) {
          queryClient.invalidateQueries({ queryKey: ['bank-transfer-beneficiaries'] }).catch(() => undefined);
        }
        queryClient.invalidateQueries({ queryKey: ['wallet-summary'] }).catch(() => undefined);
        return {
          nextScreen: 'BankTransferSuccessScreen',
          nextParams: {
            country: draft.country,
            bankName: transfer.bank_name ?? bankName,
            accountName: transfer.account_name ?? draft.accountName,
            accountNumber: transfer.masked_account_number ?? transfer.account_number ?? accountNumber,
            amount: Number(transfer.recipient_gets ?? transfer.payout_amount ?? quote.receive),
            payoutCurrency: String(transfer.payout_currency ?? payout),
            walletDebitAmount: Number(transfer.source_total_debit ?? transfer.total_amount ?? quote.total),
            walletDebitCurrency: source,
            charge: Number(transfer.fee ?? quote.fee),
            speedLabel: rail.label,
            reference: transfer.reference ?? '',
            status: transfer.status ?? 'PENDING',
            statusText: transfer.status_text ?? 'In review',
            created_at: transfer.created_at ?? new Date().toISOString(),
            timeline: transfer.timeline ?? [],
            note: transfer.note ?? draft.note,
            new_balance: newBalance,
            settlementEta: `Arrives ${arrivalLabel(rail.days)}`,
          },
        };
      },
    });
  };

  return (
    <ServicePage
      title="Review"
      onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      footer={
        <View>
          <SlideToConfirm
            label={`Slide to send ${money(quote?.total ?? 0, source)}`}
            disabled={!quote}
            colors={colors}
            onComplete={() => setPinOpen(true)}
          />
          <View style={styles.secure}>
            <AppIcon name="lock" size={12} color={colors.muted} weight="fill" />
            <Text style={styles.secureText}>Protected by your PIN</Text>
          </View>
        </View>
      }
    >
      <TransferSteps step={4} />

      <View style={styles.ticket}>
        <View style={styles.legs}>
          <View style={styles.leg}>
            <Text style={styles.legFlag}>{flagForCurrency(source)}</Text>
            <Text style={styles.legLabel}>You send</Text>
            <Text style={styles.legAmount} numberOfLines={1} adjustsFontSizeToFit>
              {money(quote?.total ?? 0, source)}
            </Text>
          </View>
          <View style={styles.arrow}>
            <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
          </View>
          <View style={[styles.leg, styles.legEnd]}>
            <Text style={styles.legFlag}>{corridor.flag}</Text>
            <Text style={styles.legLabel}>They get</Text>
            <Text style={[styles.legAmount, styles.legAmountTo]} numberOfLines={1} adjustsFontSizeToFit>
              {money(quote?.receive ?? 0, payout)}
            </Text>
          </View>
        </View>

        <View style={styles.cut} />

        <Text style={styles.name}>{draft?.accountName}</Text>
        <Text style={styles.account} selectable>
          {accountShown}
        </Text>
        <Text style={styles.meta} numberOfLines={2}>
          {[bankName, corridor.name === 'Another country' ? 'Abroad' : corridor.name].filter(Boolean).join(' · ')}
          {extras ? `\n${extras}` : ''}
        </Text>

        <View style={styles.cut} />

        {lines.map(([label, value]) => (
          <View key={label} style={styles.line}>
            <Text style={styles.lineLabel}>{label}</Text>
            <Text style={styles.lineValue}>{value}</Text>
          </View>
        ))}
      </View>

      {firstTime ? (
        <View style={styles.caution}>
          <AppIcon name="shieldCheck" size={18} color={colors.warning} weight="fill" />
          <Text style={styles.cautionText}>
            <Text style={styles.cautionTitle}>New recipient. </Text>
            Check the details with them yourself. If someone is rushing you, stop.
          </Text>
        </View>
      ) : null}

      <Text style={styles.footnote}>
        {[
          source !== payout && quote?.expiresAt ? 'Your rate is held while you confirm.' : '',
          rail?.swift ? 'Banks on the SWIFT route may take a fee.' : '',
          'You can track it, and cancel while it’s being checked.',
        ]
          .filter(Boolean)
          .join(' ')}
      </Text>

      <PinSheet
        visible={pinOpen}
        title="Confirm transfer"
        summary={`${money(quote?.receive ?? 0, payout)} → ${draft?.accountName}`}
        icon="bankAccount"
        onClose={() => setPinOpen(false)}
        onSubmit={send}
      />
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    ticket: {
      marginTop: spacing.xs,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    legs: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    leg: {
      flex: 1,
    },
    legEnd: {
      alignItems: 'flex-end',
    },
    legFlag: {
      fontSize: 24,
    },
    legLabel: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    legAmount: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    legAmountTo: {
      color: colors.primary,
    },
    arrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    cut: {
      marginVertical: spacing.m - 2,
      borderTopWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    name: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    account: {
      marginTop: 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      letterSpacing: 0.5,
      color: colors.text,
    },
    meta: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingVertical: 5,
    },
    lineLabel: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    lineValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    caution: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(251,191,36,0.14)',
    },
    cautionTitle: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cautionText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footnote: {
      marginTop: spacing.m,
      marginBottom: spacing.m,
      paddingHorizontal: 2,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    secure: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
