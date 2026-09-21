import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { buildSuccessDetails, fonts, radius, spacing } from '../../../components/ui';
import { formatCurrencyAmount } from '../../../services/currencyStore';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';
import { TransactionVisual, parseTxDate, statusLabel, statusTone, txDateTime } from '../transactions/TransactionRow';

type RouteParams = {
  transactionId?: string;
  cardId?: string;
  transaction?: {
    id?: string;
    cardId?: string;
    cardName?: string;
    merchant?: string;
    amount?: number;
    currency?: string;
    type?: 'debit' | 'credit';
    time?: string;
    status?: string;
    note?: string;
    icon?: string;
  };
};

// Shown in the header, so the list below skips them.
const HEADER_LABELS = new Set(['Amount', 'Status', 'Time', 'Transaction Type']);
const COPYABLE_LABELS = new Set(['Transaction ID', 'Reference', 'Gateway Reference']);

function mapDetailsPayload(payload: any) {
  const tx = payload?.transaction ?? {};
  const direction = String(tx?.direction ?? '').toLowerCase();
  const amount = Number(tx?.amount ?? 0);
  const signedAmount = direction === 'credit' ? Math.abs(amount) : -Math.abs(amount);

  return {
    id: String(tx?.transaction_id ?? tx?.id ?? ''),
    cardId: String(tx?.card_id ?? tx?.card?.card_id ?? ''),
    cardName: String(tx?.card_name ?? tx?.card?.name ?? 'Virtual card'),
    merchant: String(tx?.merchant ?? tx?.note ?? 'Card activity'),
    amount: signedAmount,
    currency: String(tx?.currency ?? 'USD').toUpperCase(),
    type: signedAmount >= 0 ? 'credit' : 'debit',
    time: String(tx?.created_at ?? tx?.created_at_diff ?? ''),
    status: String(tx?.status ?? 'completed'),
    note: String(tx?.note ?? ''),
    raw: tx,
  };
}

export function VirtualCardTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [copied, setCopied] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const params = (route.params ?? {}) as RouteParams;

  const transactionId = String(params.transactionId ?? params.transaction?.id ?? '').trim();
  const cardId = String(params.cardId ?? params.transaction?.cardId ?? '').trim();
  const fallback = params.transaction ?? {};

  const detailsQuery = useQuery({
    queryKey: ['virtual-card-transaction-details', transactionId, cardId],
    queryFn: () => userService.getVirtualCardTransactionDetails(transactionId, { card_id: cardId || undefined }),
    enabled: transactionId.length > 0,
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const tx = useMemo(() => {
    // An empty payload means the API has nothing more than the list row did.
    const remote = detailsQuery.data?.transaction;
    if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
      return mapDetailsPayload(detailsQuery.data);
    }
    const fallbackAmount = Number(fallback.amount ?? 0);
    const fallbackType = fallback.type === 'credit' ? 'credit' : 'debit';
    return {
      id: String(fallback.id ?? transactionId),
      cardId: String(fallback.cardId ?? cardId),
      cardName: String(fallback.cardName ?? 'Virtual card'),
      merchant: String(fallback.merchant ?? 'Card activity'),
      amount: fallbackType === 'credit' ? Math.abs(fallbackAmount) : -Math.abs(fallbackAmount),
      currency: String(fallback.currency ?? 'USD').toUpperCase(),
      type: fallbackType,
      time: String(fallback.time ?? ''),
      status: String(fallback.status ?? 'completed'),
      note: String(fallback.note ?? ''),
      raw: {} as Record<string, any>,
    };
  }, [cardId, detailsQuery.data, fallback, transactionId]);

  const signedAmount = Number(tx.amount ?? 0);
  const isCredit = signedAmount >= 0;
  const amountText = `${isCredit ? '+' : '−'}${formatCurrencyAmount(Math.abs(signedAmount), tx.currency as any)}`;
  const tone = statusTone(tx.status);
  const date = parseTxDate(tx.time);
  const kindLabel = isCredit ? 'Added to card' : 'Card payment';

  const details = useMemo(
    () =>
      buildSuccessDetails(
        {
          amount: Math.abs(signedAmount),
          charge: Number(tx.raw?.fee ?? 0),
          transactionType: tx.raw?.type ?? 'card transaction',
          transaction_id: tx.id,
          method: tx.cardName,
          account: tx.cardId,
          reference: tx.id,
          note: tx.note || tx.raw?.note,
          status: statusLabel(tx.status),
          created_at: tx.time,
        },
        tx.currency,
        [
          { label: 'Merchant', value: tx.merchant },
          ...(tx.raw?.provider_reference
            ? [{ label: 'Gateway Reference', value: String(tx.raw.provider_reference) }]
            : []),
          ...(tx.raw?.currency ? [{ label: 'Currency', value: String(tx.raw.currency) }] : []),
        ],
      ),
    [signedAmount, tx],
  );
  const listRows = details.filter((row) => !HEADER_LABELS.has(row.label));

  const receiptText = useMemo(() => {
    const lines = [
      'NyZen Card Receipt',
      `Transaction ID: ${tx.id || '-'}`,
      `Merchant: ${tx.merchant || '-'}`,
      `Card: ${tx.cardName || '-'}`,
      `Amount: ${amountText}`,
      `Status: ${statusLabel(tx.status)}`,
      `Time: ${date ? txDateTime(date) : tx.time || '-'}`,
    ];
    if (tx.note) lines.push(`Note: ${tx.note}`);
    if (tx.raw?.provider_reference) lines.push(`Gateway Reference: ${String(tx.raw.provider_reference)}`);
    return lines.join('\n');
  }, [amountText, date, tx]);

  const copyValue = async (key: string, value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopied(key);
    } catch {
      Alert.alert('Copy failed', 'Unable to copy right now.');
    }
  };

  const handleShareReceipt = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      await Share.share({ title: 'Card receipt', message: receiptText });
    } catch {
      Alert.alert('Share failed', 'Unable to share receipt right now.');
    } finally {
      setIsSharing(false);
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
        {detailsQuery.error ? (
          <Pressable style={styles.errorBanner} onPress={() => void detailsQuery.refetch()} accessibilityRole="button">
            <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{extractCardApiErrorMessage(detailsQuery.error, 'transactions')}</Text>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}

        <View style={styles.hero}>
          <TransactionVisual
            look={{ icon: fallback.icon ?? (isCredit ? 'add-circle-outline' : 'card-outline') }}
            size={64}
          />
          <Text style={styles.headline} numberOfLines={2}>
            {tx.merchant}
          </Text>
          <Text style={styles.kind}>
            {kindLabel} · {tx.cardName}
          </Text>
          <Text
            style={[
              styles.amount,
              { color: tone === 'danger' ? colors.muted : isCredit ? colors.success : colors.text },
              tone === 'danger' && styles.amountStruck,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {amountText}
          </Text>
          <View style={styles.heroMeta}>
            <View style={[styles.statusPill, { backgroundColor: toneSoft }]}>
              <AppIcon name={toneIcon} size={13} color={toneColor} weight="fill" />
              <Text style={[styles.statusText, { color: toneColor }]}>{statusLabel(tx.status)}</Text>
            </View>
            {date ? <Text style={styles.dateText}>{txDateTime(date)}</Text> : null}
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
            onPress={() => void handleShareReceipt()}
            disabled={isSharing}
            accessibilityRole="button"
          >
            <View style={styles.actionCircle}>
              {isSharing ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <AppIcon name="share" size={22} color={colors.primary} />
              )}
            </View>
            <Text style={styles.actionLabel}>Receipt</Text>
          </Pressable>
          {tx.id ? (
            <Pressable
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              onPress={() => void copyValue('header-id', tx.id)}
              accessibilityRole="button"
            >
              <View style={styles.actionCircle}>
                <AppIcon
                  name={copied === 'header-id' ? 'check' : 'copy'}
                  size={22}
                  color={copied === 'header-id' ? colors.success : colors.primary}
                />
              </View>
              <Text style={styles.actionLabel}>{copied === 'header-id' ? 'Copied' : 'Copy ID'}</Text>
            </Pressable>
          ) : null}
          {tx.cardId ? (
            <Pressable
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}
              onPress={() => navigation.navigate('SingleCardsScreen', { cardId: tx.cardId })}
              accessibilityRole="button"
            >
              <View style={styles.actionCircle}>
                <AppIcon name="card" size={22} color={colors.primary} />
              </View>
              <Text style={styles.actionLabel}>View card</Text>
            </Pressable>
          ) : null}
        </View>

        {detailsQuery.isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}

        {listRows.length ? (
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
    errorBanner: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.m,
      borderRadius: radius.l,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    retryText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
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
      gap: spacing.l,
    },
    action: {
      width: 76,
      alignItems: 'center',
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
  });
