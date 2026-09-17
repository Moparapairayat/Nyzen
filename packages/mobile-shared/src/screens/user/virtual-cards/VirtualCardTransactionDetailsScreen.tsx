import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, SuccessDetailsCard, buildSuccessDetails, fonts, spacing, TopBar } from '../../../components/ui';
import { formatSignedAmount, getActiveCurrency } from '../../../services/currencyStore';
import { extractCardApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { useTheme } from '../../../hooks/useTheme';

type RouteParams = {
  transactionId?: string;
  cardId?: string;
  transaction?: {
    id?: string;
    cardId?: string;
    cardName?: string;
    merchant?: string;
    amount?: number;
    type?: 'debit' | 'credit';
    time?: string;
    status?: string;
    note?: string;
  };
};

function mapDetailsPayload(payload: any) {
  const tx = payload?.transaction ?? {};
  const direction = String(tx?.direction ?? '').toLowerCase();
  const amount = Number(tx?.amount ?? 0);
  const signedAmount = direction === 'credit' ? Math.abs(amount) : -Math.abs(amount);
  const transactionType = String(tx?.type ?? 'card transaction')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());

  return {
    id: String(tx?.transaction_id ?? tx?.id ?? ''),
    cardId: String(tx?.card_id ?? tx?.card?.card_id ?? ''),
    cardName: String(tx?.card_name ?? tx?.card?.name ?? 'Virtual Card'),
    merchant: String(tx?.merchant ?? tx?.note ?? 'Card activity'),
    amount: signedAmount,
    type: signedAmount >= 0 ? 'credit' : 'debit',
    time: String(tx?.created_at_diff ?? tx?.created_at ?? ''),
    status: String(tx?.status ?? 'completed'),
    note: String(tx?.note ?? ''),
    raw: tx,
  };
}

export function VirtualCardTransactionDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const activeCurrency = getActiveCurrency();
  const [copied, setCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const params = (route.params ?? {}) as RouteParams;

  const transactionId = String(params.transactionId ?? params.transaction?.id ?? '').trim();
  const cardId = String(params.cardId ?? params.transaction?.cardId ?? '').trim();
  const fallback = params.transaction ?? {};

  const detailsQuery = useQuery({
    queryKey: ['virtual-card-transaction-details', transactionId, cardId],
    queryFn: () =>
      userService.getVirtualCardTransactionDetails(transactionId, {
        card_id: cardId || undefined,
      }),
    enabled: transactionId.length > 0,
    staleTime: 30_000,
    retry: false,
  });

  const tx = useMemo(() => {
    if (detailsQuery.data?.transaction) {
      return mapDetailsPayload(detailsQuery.data);
    }
    const fallbackAmount = Number(fallback.amount ?? 0);
    const fallbackType = fallback.type === 'credit' ? 'credit' : 'debit';
    const signed = fallbackType === 'credit' ? Math.abs(fallbackAmount) : -Math.abs(fallbackAmount);
    return {
      id: String(fallback.id ?? transactionId),
      cardId: String(fallback.cardId ?? cardId),
      cardName: String(fallback.cardName ?? 'Virtual Card'),
      merchant: String(fallback.merchant ?? 'Card activity'),
      amount: signed,
      type: fallbackType,
      time: String(fallback.time ?? ''),
      status: String(fallback.status ?? 'completed'),
      note: String(fallback.note ?? ''),
      raw: {},
    };
  }, [cardId, detailsQuery.data, fallback, transactionId]);

  const signedAmount = Number(tx.amount ?? 0);
  const amountText = formatSignedAmount(signedAmount, activeCurrency);
  const isCredit = signedAmount >= 0;
  const statusText = tx.status ? tx.status.replace(/\b\w/g, (char) => char.toUpperCase()) : 'Completed';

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
          status: statusText,
          created_at: tx.time,
        },
        activeCurrency,
        [
          {
            label: 'Merchant',
            value: tx.merchant,
          },
          ...(tx.raw?.provider_reference
            ? [{ label: 'Gateway Reference', value: String(tx.raw.provider_reference) }]
            : []),
          ...(tx.raw?.currency ? [{ label: 'Currency', value: String(tx.raw.currency) }] : []),
        ],
      ),
    [activeCurrency, signedAmount, statusText, tx],
  );

  const receiptText = useMemo(() => {
    const lines = [
      'Nyzen Virtual Card Receipt',
      `Transaction ID: ${tx.id || '-'}`,
      `Merchant: ${tx.merchant || '-'}`,
      `Card: ${tx.cardName || '-'}`,
      `Card ID: ${tx.cardId || '-'}`,
      `Amount: ${amountText}`,
      `Status: ${statusText}`,
      `Time: ${tx.time || '-'}`,
    ];
    if (tx.note) {
      lines.push(`Note: ${tx.note}`);
    }
    if (tx.raw?.provider_reference) {
      lines.push(`Gateway Reference: ${String(tx.raw.provider_reference)}`);
    }
    return lines.join('\n');
  }, [amountText, statusText, tx]);

  const handleCopyTransactionId = async () => {
    if (!tx.id) return;
    try {
      await Clipboard.setStringAsync(tx.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      Alert.alert('Copy failed', 'Unable to copy transaction ID right now.');
    }
  };

  const handleShareReceipt = async () => {
    if (!receiptText || isSharing) return;
    setIsSharing(true);
    try {
      await Share.share({
        title: 'Virtual Card Receipt',
        message: receiptText,
      });
    } catch {
      Alert.alert('Share failed', 'Unable to share receipt right now.');
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Card Transaction Details" subtitle={tx.cardName} onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {detailsQuery.error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>
              {extractCardApiErrorMessage(detailsQuery.error, 'transactions')}
            </Text>
            <Button label="Retry" variant="secondary" onPress={() => void detailsQuery.refetch()} />
          </Card>
        ) : null}

        <Card style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View style={styles.heroLeft}>
              <View style={styles.heroIcon}>
                <Ionicons name="card-outline" size={20} color={colors.primary} />
              </View>
              <View style={styles.heroBody}>
                <Text style={styles.heroTitle}>{tx.merchant}</Text>
                <Text style={styles.heroSubtitle}>{tx.time || tx.id}</Text>
              </View>
            </View>
            <Text style={[styles.heroAmount, isCredit ? styles.amountPositive : styles.amountNegative]}>
              {amountText}
            </Text>
          </View>
          <View style={styles.badgeRow}>
            <View style={styles.badge}>
              <Ionicons name={isCredit ? 'arrow-down' : 'arrow-up'} size={12} color={colors.primary} />
              <Text style={styles.badgeText}>{isCredit ? 'Credit' : 'Debit'}</Text>
            </View>
            <View style={styles.badge}>
              <Ionicons name="checkmark-circle" size={12} color={colors.success} />
              <Text style={styles.badgeText}>{statusText}</Text>
            </View>
          </View>
        </Card>

        {detailsQuery.isLoading ? (
          <Card>
            <Text style={styles.loadingText}>Loading transaction details...</Text>
          </Card>
        ) : null}

        <SuccessDetailsCard details={details} />

        <View style={styles.actionsRow}>
          <Button
            label={copied ? 'Copied' : 'Copy Transaction ID'}
            variant="secondary"
            disabled={!tx.id}
            onPress={() => void handleCopyTransactionId()}
          />
          <Button
            label={isSharing ? 'Sharing...' : 'Share Receipt'}
            variant="primary"
            disabled={isSharing}
            onPress={() => void handleShareReceipt()}
          />
        </View>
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
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      marginBottom: spacing.m,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    heroLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      flex: 1,
    },
    heroIcon: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroBody: {
      flex: 1,
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    heroSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    heroAmount: {
      fontFamily: fonts.bold,
      fontSize: 15,
    },
    amountPositive: {
      color: colors.success,
    },
    amountNegative: {
      color: colors.danger,
    },
    badgeRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      gap: spacing.s,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: 5,
      paddingHorizontal: spacing.s,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    badgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    actionsRow: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    errorCard: {
      marginBottom: spacing.m,
      gap: spacing.s,
    },
    errorText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
  });
