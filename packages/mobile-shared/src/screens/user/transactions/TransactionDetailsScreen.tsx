import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ReceiptActions, SuccessDetailsCard, TopBar, buildSuccessDetails, fonts, spacing } from '../../../components/ui';
import { formatCurrencyAmount, formatSignedAmount, getActiveCurrency } from '../../../services/currencyStore';
import { userService } from '../../../services/ui/user';
import type { TransactionItem } from '../../../services/ui/types';
import { useTheme } from '../../../hooks/useTheme';

type RouteParams = {
  txReference?: string;
  preferRemoteDetails?: boolean;
  transaction?: TransactionItem & { title?: string; status_text?: string };
};

const remarkIcon = (remark?: string) => {
  switch (remark) {
    case 'add_money':
      return 'add-circle-outline';
    case 'send_money':
      return 'send-outline';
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
    default:
      return 'wallet-outline';
  }
};

const humanizeRemark = (value?: string) => {
  if (!value) return 'Transaction';
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const mapWalletDetailsToTransactionItem = (payload: any): TransactionItem => {
  const transaction = payload?.transaction ?? {};
  const source = payload?.source ?? {};
  const counterparty = payload?.counterparty ?? {};
  const metadata =
    transaction?.metadata && typeof transaction.metadata === 'object' && !Array.isArray(transaction.metadata)
      ? (transaction.metadata as Record<string, any>)
      : {};
  const normalizedType = String(transaction.type ?? 'transaction')
    .toLowerCase()
    .replace(/\s+/g, '_');
  const remark = normalizedType;
  const counterpartyName =
    counterparty?.name ??
    (counterparty?.username ? `@${counterparty.username}` : null) ??
    counterparty?.mobile ??
    '';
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
        : offerTitle
          ? offerTitle
          : null;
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
    created_at_diff: transaction.created_at
      ? new Date(transaction.created_at).toLocaleString()
      : undefined,
    other_data: {
      title: humanizeRemark(remark),
      subtitle: counterpartyName || humanizeRemark(remark),
      note: transaction.note ?? source.note ?? undefined,
      message:
        source.module && source.id
          ? `${source.module} | ${source.id}`
          : source.module ?? undefined,
    },
  };
};

export function TransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { transaction, txReference: txReferenceParam, preferRemoteDetails } =
    (route.params ?? {}) as RouteParams;
  const activeCurrency = getActiveCurrency();
  const txReference =
    String(txReferenceParam ?? '').trim() ||
    String(transaction?.reference ?? transaction?.trx ?? '').trim();
  const shouldFetchRemoteDetails = preferRemoteDetails !== false;
  const { data: detailsData } = useQuery({
    queryKey: ['wallet-transaction-details', txReference],
    queryFn: () => userService.getWalletTransactionDetails(txReference),
    enabled: shouldFetchRemoteDetails && txReference.length > 0,
    staleTime: 30_000,
    retry: false,
  });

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
  const transactionCurrency = String(
    detailsData?.transaction?.currency ??
      (transaction as Record<string, any> | undefined)?.currency ??
      activeCurrency,
  )
    .trim()
    .toUpperCase() || activeCurrency;
  const amountValue = Number(
    raw.amount ??
      raw.total_amount ??
      raw.final_amount ??
      raw.payable ??
      0,
  );
  const isDebit = raw.trx_type === '-' || raw.trx_type === 'debit';
  const signedAmount = isDebit ? -Math.abs(amountValue) : Math.abs(amountValue);
  const title = raw.other_data?.title ?? humanizeRemark(raw.remark);
  const subtitle = raw.created_at_diff ?? raw.created_at ?? '';
  const status = raw.status_text ?? raw.status ?? 'Success';
  const transactionId = String(raw.reference ?? raw.trx ?? raw.id ?? txReference ?? '').trim();
  const statusLower = String(status).toLowerCase();
  const statusTone = useMemo(() => {
    if (statusLower.includes('fail') || statusLower.includes('reject')) {
      return {
        icon: 'close-circle-outline' as const,
        textColor: '#FFD7DF',
        pillBg: 'rgba(228,88,88,0.22)',
        pillBorder: 'rgba(228,88,88,0.35)',
      };
    }
    if (statusLower.includes('pending') || statusLower.includes('process')) {
      return {
        icon: 'time-outline' as const,
        textColor: '#FFE8B9',
        pillBg: 'rgba(200,142,47,0.24)',
        pillBorder: 'rgba(200,142,47,0.38)',
      };
    }
    return {
      icon: 'checkmark-circle-outline' as const,
      textColor: '#CEFFE8',
      pillBg: 'rgba(43,182,115,0.24)',
      pillBorder: 'rgba(43,182,115,0.38)',
    };
  }, [statusLower]);
  const heroAmountColor = isDebit ? '#FFD2D2' : '#E6FFF6';
  const shortTransactionId = transactionId.length > 16 ? `${transactionId.slice(0, 16)}...` : transactionId;
  const details = useMemo(
    () => {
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
      const extras = raw.details ? [{ label: 'Details', value: String(raw.details) }] : [];

      if (offerTitle) {
        extras.push({ label: 'Offer', value: offerTitle });
      }
      if (offerCode) {
        extras.push({ label: 'Offer Code', value: offerCode });
      }
      if (Number.isFinite(offerDiscount) && offerDiscount > 0) {
        extras.push({
          label: 'Offer Discount',
          value: formatCurrencyAmount(offerDiscount, transactionCurrency as any),
        });
      }
      if (couponCode) {
        extras.push({ label: 'Coupon', value: couponCode });
      }
      if (Number.isFinite(couponDiscount) && couponDiscount > 0) {
        extras.push({
          label: 'Discount',
          value: formatCurrencyAmount(couponDiscount, transactionCurrency as any),
        });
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
          amount: Math.abs(amountValue),
          transactionType: title,
          note: raw.note ?? raw.details ?? raw.other_data?.note ?? raw.other_data?.message,
          reference: raw.reference ?? raw.trx ?? raw.id,
          status,
          created_at: raw.created_at ?? raw.created_at_diff,
        },
        transactionCurrency,
        extras,
      );
    },
    [raw, amountValue, title, status, transactionCurrency, detailsData],
  );

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Transaction Details" subtitle={title} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroLeft}>
              <View style={styles.heroIcon}>
                <Ionicons name={remarkIcon(raw.remark) as any} size={20} color={colors.white} />
              </View>
              <View>
                <Text style={styles.heroTitle}>{title}</Text>
                <Text style={styles.heroSubtitle}>{subtitle || 'Processed securely with NyZen'}</Text>
              </View>
            </View>
            <View style={styles.brandPill}>
              <Ionicons name="shield-checkmark-outline" size={13} color={colors.white} />
              <Text style={styles.brandPillText}>NyZen Secure</Text>
            </View>
          </View>

          <Text style={[styles.heroAmount, { color: heroAmountColor }]}>
            {formatSignedAmount(signedAmount, transactionCurrency as any)}
          </Text>

          <View style={styles.heroMetaRow}>
            {shortTransactionId ? (
              <View style={styles.metaPill}>
                <Ionicons name="pricetag-outline" size={12} color="rgba(255,255,255,0.82)" />
                <Text style={styles.metaPillText}>ID: {shortTransactionId}</Text>
              </View>
            ) : null}
            <View
              style={[
                styles.metaPill,
                {
                  backgroundColor: statusTone.pillBg,
                  borderColor: statusTone.pillBorder,
                },
              ]}
            >
              <Ionicons name={statusTone.icon} size={12} color={statusTone.textColor} />
              <Text style={[styles.metaPillText, { color: statusTone.textColor }]}>{status}</Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Detailed Breakdown</Text>
          <Text style={styles.sectionSubtitle}>Every amount and reference for this transaction.</Text>
        </View>

        <SuccessDetailsCard details={details} title="Transaction Summary" />
        <ReceiptActions
          details={details}
          receiptTitle="NyZen Transaction Receipt"
          filePrefix="nyzen-transaction"
          transactionReference={txReference || transactionId}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (
  colors: typeof import('../../../components/ui/theme').lightColors,
  _isDark: boolean,
) =>
  StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.m,
    paddingBottom: spacing.xxl,
    gap: spacing.m,
  },
  heroCard: {
    borderRadius: 24,
    padding: spacing.l,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.m,
  },
  heroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    flex: 1,
  },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.white,
  },
  heroSubtitle: {
    marginTop: spacing.xs,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  heroAmount: {
    marginTop: spacing.m,
    fontFamily: fonts.bold,
    fontSize: 28,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  brandPillText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.white,
  },
  heroMetaRow: {
    marginTop: spacing.m,
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: spacing.s,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  metaPillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: 'rgba(255,255,255,0.92)',
  },
  sectionHeader: {
    marginBottom: -spacing.s,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  sectionSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.body,
  },
  });


