import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ReceiptActions, buildSuccessDetails, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import type { TransactionItem } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';
import { TransactionLook, TransactionVisual, parseTxDate, statusLabel, statusTone, txDateTime } from './TransactionRow';
import { railLabel } from '../accounts/accountKit';

type RouteParams = {
  txReference?: string;
  preferRemoteDetails?: boolean;
  transaction?: TransactionItem & { title?: string; status_text?: string; currency?: string };
  look?: TransactionLook & { title?: string };
};

// Shown in the header, so the list below skips them.
const HEADER_LABELS = new Set(['Amount', 'Status', 'Time', 'Transaction Type']);
const COPYABLE_LABELS = new Set(['Transaction ID', 'Reference']);

const remarkIcon = (remark?: string) => {
  switch (remark) {
    case 'add_money':
      return 'add-circle-outline';
    case 'transfer':
    case 'send_money':
      return 'send-outline';
    case 'transfer_receive':
      return 'download-outline';
    case 'make_payment':
      return 'card-outline';
    case 'bill_pay':
      return 'receipt-outline';
    case 'bank_transfer':
      return 'swap-horizontal-outline';
    case 'request_money':
      return 'hand-right-outline';
    case 'remittance':
      return 'globe-outline';
    case 'donation':
      return 'heart-outline';
    case 'currency_convert':
      return 'swap-horizontal-outline';
    default:
      return 'wallet-outline';
  }
};

// Fields a provider leaves on a transaction, in the order they read best.
const META_ROWS: Array<[string, string]> = [
  ['payer_name', 'From'],
  ['payer_bank', "Payer's bank"],
  ['payer_reference', 'Payer reference'],
  ['category', 'Category'],
  ['biller', 'Biller'],
  ['biller_name', 'Biller'],
  ['operator_name', 'Operator'],
  ['provider_name', 'Provider'],
  ['bank_name', 'Bank'],
  ['destination_name', 'To'],
  ['account_number', 'Account'],
  ['destination_identifier', 'Account'],
  ['customer_id', 'Customer ID'],
  ['phone_number', 'Mobile number'],
  ['recipient_phone', 'Mobile number'],
  ['country_name', 'Country'],
  ['pack_description', 'Plan'],
];

type LifecycleStep = { key: string; label: string; state: 'done' | 'active' | 'todo' | 'failed'; timestamp?: string };

function lifecycleSteps(raw: unknown): LifecycleStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row) => row && typeof row === 'object')
    .map((row: any) => {
      const state = String(row.state ?? '').toLowerCase();
      return {
        key: String(row.key ?? row.label ?? 'step'),
        label: String(row.label ?? row.key ?? 'Step'),
        state: state === 'done' || state === 'active' || state === 'failed' ? state : 'todo',
        timestamp: String(row.timestamp ?? '').trim() || undefined,
      } as LifecycleStep;
    });
}

// Debits worth sharing with a friend: purchases and bills, not moving your own money.
const NOT_SPLITTABLE =
  /^(add_money|currency_convert|bank_transfer|remittance|donation|request_money|transfer|send_money|savings|investment|loan|withdraw|mfs|microfinance|card_fund|card_topup)/;

const humanizeRemark = (value?: string) => {
  if (!value) return 'Transaction';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
};

const mapWalletDetailsToTransactionItem = (payload: any): TransactionItem => {
  const transaction = payload?.transaction ?? {};
  const source = payload?.source ?? {};
  const counterparty = payload?.counterparty ?? {};
  const metadata =
    transaction?.metadata && typeof transaction.metadata === 'object' && !Array.isArray(transaction.metadata)
      ? (transaction.metadata as Record<string, any>)
      : {};
  const remark = String(transaction.type ?? 'transaction')
    .toLowerCase()
    .replace(/\s+/g, '_');
  const counterpartyName =
    counterparty?.name ?? (counterparty?.username ? `@${counterparty.username}` : null) ?? counterparty?.mobile ?? '';
  const sourceExtra = source?.extra ?? {};
  const couponCode = String(sourceExtra?.coupon_code ?? metadata?.coupon_code ?? '').trim();
  const couponDiscount = Number(sourceExtra?.coupon_discount ?? metadata?.coupon_discount ?? 0);
  const offerTitle = String(sourceExtra?.offer_title ?? metadata?.offer_title ?? '').trim();
  const offerCode = String(sourceExtra?.offer_code ?? metadata?.offer_code ?? '').trim();
  const offerDiscount = Number(sourceExtra?.offer_discount ?? metadata?.offer_discount ?? 0);
  const couponSummary =
    couponCode && Number.isFinite(couponDiscount) && couponDiscount > 0
      ? `Coupon ${couponCode} (-${couponDiscount})`
      : couponCode
        ? `Coupon ${couponCode}`
        : null;
  const offerSummary =
    offerCode && Number.isFinite(offerDiscount) && offerDiscount > 0
      ? `Offer ${offerCode} (-${offerDiscount})`
      : offerCode
        ? `Offer ${offerCode}`
        : offerTitle || null;
  const detailsParts = [
    sourceExtra?.category ? `${sourceExtra.category}` : null,
    sourceExtra?.biller ? `${sourceExtra.biller}` : null,
    sourceExtra?.destination_name ? `${sourceExtra.destination_name}` : null,
    sourceExtra?.destination_identifier ? `${sourceExtra.destination_identifier}` : null,
    counterpartyName || null,
    offerSummary,
    couponSummary,
  ].filter(Boolean);

  return {
    trx: transaction.reference,
    trx_type: String(transaction.direction ?? '').toLowerCase() === 'debit' ? '-' : '+',
    amount: transaction.amount,
    charge: transaction.fee,
    total_amount: transaction.gross_amount,
    final_amount: transaction.net_amount,
    remark,
    details: detailsParts.join(' | '),
    note: transaction.note ?? source.note ?? null,
    reference: transaction.reference,
    status: source.status ?? transaction.status,
    status_text: source.status ?? transaction.status,
    created_at: transaction.created_at,
    created_at_diff: transaction.created_at ? new Date(transaction.created_at).toLocaleString() : undefined,
    other_data: {
      title: humanizeRemark(remark),
      subtitle: counterpartyName || humanizeRemark(remark),
      note: transaction.note ?? source.note ?? undefined,
      message: source.module && source.id ? `${source.module} | ${source.id}` : (source.module ?? undefined),
    },
  };
};

export function TransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {
    transaction,
    txReference: txReferenceParam,
    preferRemoteDetails,
    look: lookParam,
  } = (route.params ?? {}) as RouteParams;
  const activeCurrency = getActiveCurrency();
  const txReference =
    String(txReferenceParam ?? '').trim() || String(transaction?.reference ?? transaction?.trx ?? '').trim();
  const shouldFetchRemoteDetails = preferRemoteDetails !== false;
  const [copied, setCopied] = useState<string | null>(null);

  const { data: detailsData, isLoading } = useQuery({
    queryKey: ['wallet-transaction-details', txReference],
    queryFn: () => userService.getWalletTransactionDetails(txReference),
    enabled: shouldFetchRemoteDetails && txReference.length > 0,
    staleTime: 30_000,
    retry: false,
    // A transaction still on its way is checked again every few seconds.
    refetchInterval: (query) =>
      statusTone(String((query.state.data as any)?.transaction?.status ?? '')) === 'warning' ? 6000 : false,
  });

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const raw = useMemo(() => {
    const base = transaction ?? ({} as TransactionItem);
    if (!detailsData) return base;
    const mapped = mapWalletDetailsToTransactionItem(detailsData);
    return {
      ...base,
      ...mapped,
      other_data: {
        ...(base.other_data ?? {}),
        ...(mapped.other_data ?? {}),
      },
    } as TransactionItem;
  }, [transaction, detailsData]);

  const transactionCurrency =
    String(detailsData?.transaction?.currency ?? transaction?.currency ?? activeCurrency)
      .trim()
      .toUpperCase() || activeCurrency;
  const amountValue = Math.abs(Number(raw.amount ?? raw.total_amount ?? raw.final_amount ?? raw.payable ?? 0));
  const isDebit = raw.trx_type === '-' || raw.trx_type === 'debit';
  const title = raw.other_data?.title ?? humanizeRemark(raw.remark);
  const status = String(raw.status_text ?? raw.status ?? 'Success');
  const tone = statusTone(status);
  const transactionId = String(raw.reference ?? raw.trx ?? raw.id ?? txReference ?? '').trim();
  const date = parseTxDate(String(raw.created_at ?? ''));

  // The same picture as the row the customer tapped; the API fills gaps.
  const apiCounterparty = detailsData?.counterparty ?? null;
  const counterpartyName = String(apiCounterparty?.name ?? apiCounterparty?.username ?? '').trim();
  const look: TransactionLook = {
    logoUrl:
      lookParam?.logoUrl ??
      (String(detailsData?.transaction?.logo_url ?? detailsData?.transaction?.metadata?.logo_url ?? '').trim() ||
        undefined),
    counterparty:
      lookParam?.counterparty ??
      (counterpartyName
        ? {
            type: String(apiCounterparty?.type ?? (apiCounterparty?.username ? 'USER' : '')).toUpperCase() || undefined,
            name: counterpartyName,
            avatarUrl: String(apiCounterparty?.avatar_url ?? '').trim() || undefined,
          }
        : undefined),
    icon: lookParam?.icon ?? remarkIcon(raw.remark),
  };
  const person = look.counterparty?.type === 'USER' ? look.counterparty.name : undefined;
  // Money paid in through issued account details names who paid and over which rail.
  const txMeta: Record<string, any> =
    detailsData?.transaction?.metadata && typeof detailsData.transaction.metadata === 'object'
      ? detailsData.transaction.metadata
      : {};
  const payerName = isDebit ? '' : String(txMeta.payer_name ?? txMeta.sender_name ?? '').trim();
  const rail = railLabel(txMeta.rail ?? txMeta.payment_rail);
  const headline = person ?? (payerName || lookParam?.title || title);
  const kindLabel = person
    ? isDebit
      ? 'Sent money'
      : 'Received money'
    : payerName
      ? `Bank transfer${rail ? ` · ${rail}` : ''}`
      : title;

  const details = useMemo(() => {
    const metadata =
      detailsData?.transaction?.metadata &&
      typeof detailsData.transaction.metadata === 'object' &&
      !Array.isArray(detailsData.transaction.metadata)
        ? (detailsData.transaction.metadata as Record<string, any>)
        : {};
    const couponCode = String(metadata.coupon_code ?? '').trim();
    const couponDiscount = Number(metadata.coupon_discount ?? 0);
    const offerTitle = String(metadata.offer_title ?? '').trim();
    const offerCode = String(metadata.offer_code ?? '').trim();
    const offerDiscount = Number(metadata.offer_discount ?? 0);
    const originalAmount = Number(metadata.original_amount ?? 0);
    // With the full record, each provider field gets its own row; without it, the one-line summary.
    const extras: Array<{ label: string; value: string }> = [];
    if (detailsData) {
      const seen = new Set<string>();
      META_ROWS.forEach(([key, label]) => {
        const value = metadata[key];
        const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
        if (!text || text.length > 80 || seen.has(label)) return;
        seen.add(label);
        extras.push({ label, value: text });
      });
      const paidVia = railLabel(metadata.rail ?? metadata.payment_rail);
      if (paidVia) extras.push({ label: 'Paid via', value: paidVia });
      const delivered = Number(metadata.delivered_amount ?? 0);
      const deliveredCurrency = String(metadata.delivered_currency ?? '')
        .trim()
        .toUpperCase();
      if (Number.isFinite(delivered) && delivered > 0 && deliveredCurrency) {
        extras.push({ label: 'Delivered', value: formatCurrencyAmount(delivered, deliveredCurrency as any) });
      }
    } else if (raw.details) {
      extras.push({ label: 'Details', value: String(raw.details) });
    }

    if (offerTitle) extras.push({ label: 'Offer', value: offerTitle });
    if (offerCode) extras.push({ label: 'Offer Code', value: offerCode });
    if (Number.isFinite(offerDiscount) && offerDiscount > 0) {
      extras.push({ label: 'Offer Discount', value: formatCurrencyAmount(offerDiscount, transactionCurrency as any) });
    }
    if (couponCode) extras.push({ label: 'Coupon', value: couponCode });
    if (Number.isFinite(couponDiscount) && couponDiscount > 0) {
      extras.push({ label: 'Discount', value: formatCurrencyAmount(couponDiscount, transactionCurrency as any) });
    }
    if (Number.isFinite(originalAmount) && originalAmount > 0) {
      extras.push({
        label: 'Original Amount',
        value: formatCurrencyAmount(originalAmount, transactionCurrency as any),
      });
    }

    return buildSuccessDetails(
      {
        ...raw,
        amount: amountValue,
        transactionType: title,
        note: detailsData
          ? (raw.note ?? raw.other_data?.note)
          : (raw.note ?? raw.details ?? raw.other_data?.note ?? raw.other_data?.message),
        reference: raw.reference ?? raw.trx ?? raw.id,
        status,
        created_at: raw.created_at ?? raw.created_at_diff,
      },
      transactionCurrency,
      extras,
    );
  }, [raw, amountValue, title, status, transactionCurrency, detailsData]);

  const listRows = details.filter((row) => !HEADER_LABELS.has(row.label));

  // Money sent to a person can be sent again in two taps.
  const canSendAgain =
    isDebit &&
    Boolean(person) &&
    ['transfer', 'send_money'].includes(String(raw.remark ?? '').toLowerCase()) &&
    Boolean(apiCounterparty?.username || apiCounterparty?.mobile);
  const sendAgain = () => {
    const username = String(apiCounterparty?.username ?? '')
      .trim()
      .replace(/^@+/, '');
    const mobile = String(apiCounterparty?.mobile ?? '').trim();
    const identifier = username ? `@${username}` : mobile;
    navigation.navigate('SendMoneyAmountScreen', {
      recipient: {
        name: person,
        phone: mobile || identifier,
        identifier,
        username: username || undefined,
        avatar_url: look.counterparty?.avatarUrl,
      },
      recipientIdentifier: identifier,
    });
  };

  const remark = String(raw.remark ?? '').toLowerCase();
  const metadata: Record<string, any> =
    detailsData?.transaction?.metadata && typeof detailsData.transaction.metadata === 'object'
      ? detailsData.transaction.metadata
      : {};
  const steps = lifecycleSteps(
    detailsData?.status_lifecycle?.steps ?? detailsData?.transaction?.status_lifecycle?.steps,
  );
  const preBalance = Number(detailsData?.transaction?.pre_balance);
  const postBalance = Number(detailsData?.transaction?.post_balance);
  const balanceCurrency = String(detailsData?.transaction?.balance_currency ?? transactionCurrency).toUpperCase();
  const hasBalance =
    detailsData?.transaction?.pre_balance != null &&
    detailsData?.transaction?.post_balance != null &&
    Number.isFinite(preBalance) &&
    Number.isFinite(postBalance) &&
    tone !== 'danger';

  // One more of the same, where the app can start it for you.
  const again: { label: string; icon: AppIconName; run: () => void } | null = canSendAgain
    ? { label: 'Send again', icon: 'send', run: () => sendAgain() }
    : remark === 'airtime' || remark.startsWith('airtime')
      ? {
          label: 'Recharge',
          icon: 'airtime',
          run: () =>
            navigation.navigate('AirtimeRechargeScreen', {
              preset: {
                countryCode: String(metadata.country_code ?? '').trim() || undefined,
                phoneNumber: String(metadata.phone_number ?? metadata.recipient_phone ?? '').trim() || undefined,
                operatorId: Number(metadata.operator_id) || undefined,
              },
            }),
        }
      : remark.startsWith('bill')
        ? { label: 'Pay again', icon: 'billPay', run: () => navigation.navigate('BillPayScreen') }
        : remark === 'request_money'
          ? { label: 'Request', icon: 'request', run: () => navigation.navigate('RequestMoneyScreen') }
          : null;

  const canSplit = isDebit && tone === 'success' && !person && amountValue > 0 && !NOT_SPLITTABLE.test(remark);
  const split = () =>
    navigation.navigate('RequestMoneyScreen', {
      amount: (Math.round((amountValue / 2) * 100) / 100).toFixed(2),
      note: `Split: ${headline}`,
    });

  const getHelp = () =>
    navigation.navigate('NewTicketScreen', {
      subject: `Help with ${headline}`.slice(0, 120),
      message: [
        `Reference: ${transactionId || '-'}`,
        `Amount: ${formatCurrencyAmount(amountValue, transactionCurrency as any)}`,
        date ? `Date: ${txDateTime(date)}` : '',
        `Status: ${statusLabel(status)}`,
        '',
        'What went wrong: ',
      ]
        .filter((line, index, all) => line !== '' || index === all.length - 2)
        .join('\n'),
    });

  const copyValue = async (key: string, value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  };

  const toneColor = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.success;
  const toneSoft =
    tone === 'danger'
      ? isDark
        ? 'rgba(248,113,113,0.16)'
        : '#FDECEC'
      : tone === 'warning'
        ? isDark
          ? 'rgba(251,191,36,0.16)'
          : '#FEF3C7'
        : isDark
          ? 'rgba(52,211,153,0.16)'
          : '#E3F4E8';
  const toneIcon: AppIconName = tone === 'danger' ? 'closeCircle' : tone === 'warning' ? 'clock' : 'checkCircle';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
        <Text style={styles.headerTitle}>Details</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TransactionVisual look={look} size={64} />
          <Text style={styles.headline} numberOfLines={2}>
            {headline}
          </Text>
          <Text style={styles.kind}>{kindLabel}</Text>
          <Text
            style={[
              styles.amount,
              { color: tone === 'danger' ? colors.muted : isDebit ? colors.text : colors.success },
              tone === 'danger' && styles.amountStruck,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {isDebit ? '−' : '+'}
            {formatCurrencyAmount(amountValue, transactionCurrency as any)}
          </Text>
          <View style={styles.heroMeta}>
            <View style={[styles.statusPill, { backgroundColor: toneSoft }]}>
              <AppIcon name={toneIcon} size={13} color={toneColor} weight="fill" />
              <Text style={[styles.statusText, { color: toneColor }]}>{statusLabel(status)}</Text>
            </View>
            {date ? <Text style={styles.dateText}>{txDateTime(date)}</Text> : null}
          </View>
        </View>

        <View style={styles.actions}>
          <ReceiptActions
            details={details}
            receiptTitle="NyZen Transaction Receipt"
            filePrefix="nyzen-transaction"
            transactionReference={txReference || transactionId}
            renderTrigger={({ share, busy }) => (
              <Pressable
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                onPress={share}
                disabled={busy}
                accessibilityRole="button"
              >
                <View style={styles.actionCircle}>
                  {busy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <AppIcon name="share" size={22} color={colors.primary} />
                  )}
                </View>
                <Text style={styles.actionLabel}>Receipt</Text>
              </Pressable>
            )}
          />
          {again ? (
            <Pressable
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              onPress={again.run}
              accessibilityRole="button"
            >
              <View style={styles.actionCircle}>
                <AppIcon name={again.icon} size={22} color={colors.primary} />
              </View>
              <Text style={styles.actionLabel}>{again.label}</Text>
            </Pressable>
          ) : null}
          {canSplit ? (
            <Pressable
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              onPress={split}
              accessibilityRole="button"
              accessibilityLabel="Split with a friend"
            >
              <View style={styles.actionCircle}>
                <AppIcon name="users" size={22} color={colors.primary} />
              </View>
              <Text style={styles.actionLabel}>Split</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={getHelp}
            accessibilityRole="button"
          >
            <View style={styles.actionCircle}>
              <AppIcon name="support" size={22} color={colors.primary} />
            </View>
            <Text style={styles.actionLabel}>Get help</Text>
          </Pressable>
        </View>

        {steps.length > 0 && tone !== 'success' ? (
          <View style={styles.card}>
            <View style={styles.progressHead}>
              <Text style={styles.progressTitle}>Progress</Text>
              {tone === 'warning' ? (
                <View style={styles.liveChip}>
                  <View style={styles.liveDot} />
                  <Text style={styles.liveText}>Updating</Text>
                </View>
              ) : null}
            </View>
            {steps.map((step, index) => {
              const done = step.state === 'done';
              const active = step.state === 'active';
              const failed = step.state === 'failed';
              const dot = failed ? colors.danger : done ? colors.success : active ? colors.primary : colors.border;
              return (
                <View key={`${step.key}-${index}`} style={styles.stepRow}>
                  <View style={styles.stepRail}>
                    <View
                      style={[
                        styles.stepDot,
                        { borderColor: dot },
                        (done || failed) && { backgroundColor: dot },
                        active && { backgroundColor: colors.primarySoft },
                      ]}
                    >
                      {done ? <AppIcon name="check" size={9} color={colors.white} weight="bold" /> : null}
                      {failed ? <AppIcon name="close" size={9} color={colors.white} weight="bold" /> : null}
                    </View>
                    {index < steps.length - 1 ? (
                      <View style={[styles.stepLine, done && { backgroundColor: colors.success }]} />
                    ) : null}
                  </View>
                  <View style={styles.stepBody}>
                    <Text style={[styles.stepLabel, !done && !active && !failed && { color: colors.muted }]}>
                      {step.label}
                    </Text>
                    <Text style={styles.stepTime}>
                      {step.timestamp ? txDateTime(parseTxDate(step.timestamp)) : active ? 'In progress' : 'Waiting'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {hasBalance ? (
          <View style={styles.balanceCard}>
            <View style={styles.balanceSide}>
              <Text style={styles.balanceLabel}>Balance before</Text>
              <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(preBalance, balanceCurrency as any)}
              </Text>
            </View>
            <View style={styles.balanceArrow}>
              <AppIcon name="arrowRight" size={16} color={colors.primary} weight="bold" />
            </View>
            <View style={[styles.balanceSide, styles.balanceSideEnd]}>
              <Text style={styles.balanceLabel}>Balance after</Text>
              <Text style={[styles.balanceValue, styles.balanceAfter]} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrencyAmount(postBalance, balanceCurrency as any)}
              </Text>
            </View>
          </View>
        ) : null}

        {isLoading && !transaction ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : listRows.length ? (
          <View style={styles.card}>
            {listRows.map((row, index) => {
              const copyable = COPYABLE_LABELS.has(row.label);
              const key = `${row.label}-${index}`;
              return (
                <View key={key} style={[styles.row, index === 0 && styles.rowFirst]}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  {copyable ? (
                    <Pressable
                      style={styles.copyRow}
                      onPress={() => void copyValue(key, row.value)}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy ${row.label}`}
                      hitSlop={6}
                    >
                      <Text style={styles.rowValue} numberOfLines={1}>
                        {row.value}
                      </Text>
                      <AppIcon
                        name={copied === key ? 'check' : 'copy'}
                        size={15}
                        color={copied === key ? colors.success : colors.primary}
                      />
                    </Pressable>
                  ) : (
                    <Text style={styles.rowValue} numberOfLines={3}>
                      {row.value}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerSpacer: {
      width: 44,
    },
    headerTitle: {
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    hero: {
      marginTop: spacing.s,
      alignItems: 'center',
    },
    headline: {
      marginTop: spacing.m,
      textAlign: 'center',
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    kind: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    amount: {
      marginTop: spacing.s + 4,
      fontSize: 40,
      lineHeight: 48,
      fontFamily: fonts.bold,
    },
    amountStruck: {
      textDecorationLine: 'line-through',
    },
    heroMeta: {
      marginTop: spacing.s,
      alignItems: 'center',
      gap: 6,
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.s + 4,
      height: 28,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    dateText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    actions: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.m,
    },
    action: {
      width: 72,
      alignItems: 'center',
    },
    progressHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: spacing.s + 4,
      paddingBottom: spacing.s,
    },
    progressTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    liveChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7',
    },
    liveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.warning,
    },
    liveText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: isDark ? colors.warning : '#B45309',
    },
    stepRow: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    stepRail: {
      width: 18,
      alignItems: 'center',
    },
    stepDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: 16,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    stepBody: {
      flex: 1,
      paddingBottom: spacing.s + 4,
    },
    stepLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTime: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceCard: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    balanceSide: {
      flex: 1,
    },
    balanceSideEnd: {
      alignItems: 'flex-end',
    },
    balanceLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    balanceValue: {
      marginTop: 2,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    balanceAfter: {
      color: colors.text,
    },
    balanceArrow: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    actionCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    loading: {
      marginTop: spacing.l,
      alignItems: 'center',
    },
    card: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 48,
      paddingVertical: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowFirst: {
      borderTopWidth: 0,
    },
    rowLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    copyRow: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    note: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingHorizontal: spacing.xs,
    },
    noteText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
