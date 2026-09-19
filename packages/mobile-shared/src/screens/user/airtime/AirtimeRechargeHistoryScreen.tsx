import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Card, Chip, Input, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type AirtimeHistoryRecord = {
  trx: string;
  amount: number;
  charge: number;
  status: string;
  statusText: string;
  createdAt: string;
  recipient: string;
  countryCode: string | null;
  operatorName: string;
  reference: string;
  note?: string;
  category?: string;
  billPaymentId?: string;
  providerTransactionId?: string | null;
  providerStatus?: string | null;
  operatorTransactionId?: string | null;
  walletAmount?: number | null;
  walletCurrency?: string | null;
  providerRequestAmount?: number | null;
  providerRequestCurrency?: string | null;
  deliveredAmount?: number | null;
  deliveredCurrency?: string | null;
  operatorId?: number | null;
  verificationHash?: string | null;
};

const statusFilters = ['All', 'Completed', 'Pending', 'Failed'];

function parseAccountNumber(value: string) {
  const raw = String(value || '').trim();
  if (!raw) {
    return { countryCode: null, recipient: '' };
  }
  if (!raw.includes(':')) {
    return { countryCode: null, recipient: raw };
  }
  const [countryCodeRaw, recipientRaw] = raw.split(':');
  return {
    countryCode: countryCodeRaw?.trim().toUpperCase() || null,
    recipient: recipientRaw?.trim() || raw,
  };
}

function mapRows(data: any): AirtimeHistoryRecord[] {
  const topUps = extractList<any>(data, 'top_ups');
  const rows = topUps.length ? topUps : extractList<any>(data, 'histories');
  return rows.map((row, index) => {
    const trx = String(row.trx ?? row.transaction_id ?? row.bill_payment_id ?? `AIRTIME-${index + 1}`);
    const accountMeta = parseAccountNumber(String(row.account_number ?? row.reference ?? row.recipient ?? ''));
    const status = String(row.status ?? row.status_text ?? 'COMPLETED').toUpperCase();
    return {
      trx,
      amount: Number(row.amount ?? row.total_amount ?? row.final_amount ?? 0),
      charge: Number(row.charge ?? row.fee ?? 0),
      status,
      statusText: String(row.status_text ?? row.status ?? 'Completed'),
      createdAt: String(row.created_at_diff ?? row.created_at ?? ''),
      recipient: String(row.recipient ?? accountMeta.recipient ?? ''),
      countryCode: row.country_code ? String(row.country_code).toUpperCase() : accountMeta.countryCode,
      operatorName: String(row.biller ?? row.operator_name ?? 'Airtime'),
      reference: String(row.reference ?? row.account_number ?? ''),
      note: row.note ? String(row.note) : undefined,
      category: row.category ? String(row.category) : undefined,
      billPaymentId: row.bill_payment_id ? String(row.bill_payment_id) : undefined,
      providerTransactionId: row.provider_transaction_id ? String(row.provider_transaction_id) : null,
      providerStatus: row.provider_status ? String(row.provider_status) : null,
      operatorTransactionId: row.operator_transaction_id ? String(row.operator_transaction_id) : null,
      walletAmount: Number.isFinite(Number(row.wallet_amount)) ? Number(row.wallet_amount) : null,
      walletCurrency: row.wallet_currency ? String(row.wallet_currency).toUpperCase() : null,
      providerRequestAmount: Number.isFinite(Number(row.provider_request_amount))
        ? Number(row.provider_request_amount)
        : null,
      providerRequestCurrency: row.provider_request_currency
        ? String(row.provider_request_currency).toUpperCase()
        : null,
      deliveredAmount: Number.isFinite(Number(row.delivered_amount))
        ? Number(row.delivered_amount)
        : null,
      deliveredCurrency: row.delivered_currency
        ? String(row.delivered_currency).toUpperCase()
        : null,
      operatorId: Number.isFinite(Number(row.operator_id)) ? Number(row.operator_id) : null,
      verificationHash: row.verification_hash ? String(row.verification_hash) : null,
    };
  });
}

function normalizeStatusFilter(status: string) {
  const normalized = status.trim().toUpperCase();
  if (normalized === 'FAILED') return ['FAILED', 'CANCELED', 'EXPIRED'];
  if (normalized === 'PENDING') return ['PENDING'];
  if (normalized === 'COMPLETED') return ['COMPLETED', 'SUCCEEDED', 'SUCCESS'];
  return [];
}

function isRetryable(status: string) {
  const normalized = status.trim().toUpperCase();
  return ['FAILED', 'CANCELED', 'EXPIRED'].includes(normalized);
}

function statusTone(status: string) {
  const normalized = status.trim().toUpperCase();
  if (['COMPLETED', 'SUCCEEDED', 'SUCCESS'].includes(normalized)) return 'success';
  if (['PENDING', 'PROCESSING', 'INITIATED'].includes(normalized)) return 'warning';
  return 'danger';
}

export function AirtimeRechargeHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [copiedTrx, setCopiedTrx] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['airtime-history'],
    queryFn: () => userService.getAirtimeHistory(),
  });

  const records = useMemo(() => mapRows(data), [data]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const allowedStatuses = statusFilter === 'All' ? [] : normalizeStatusFilter(statusFilter);
    return records.filter((item) => {
      const byStatus =
        !allowedStatuses.length || allowedStatuses.includes(item.status.trim().toUpperCase());
      const bySearch =
        !query ||
        item.trx.toLowerCase().includes(query) ||
        item.operatorName.toLowerCase().includes(query) ||
        item.recipient.toLowerCase().includes(query);
      return byStatus && bySearch;
    });
  }, [records, search, statusFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, item) => {
        const walletAmount = Number(item.walletAmount ?? item.amount ?? 0);
        const walletCurrency = String(item.walletCurrency ?? activeCurrency).toUpperCase();
        acc.totalsByCurrency[walletCurrency] = (acc.totalsByCurrency[walletCurrency] ?? 0) + walletAmount;
        acc.count += 1;
        if (['COMPLETED', 'SUCCEEDED', 'SUCCESS'].includes(item.status)) acc.completed += 1;
        if (['PENDING', 'PROCESSING', 'INITIATED'].includes(item.status)) acc.pending += 1;
        return acc;
      },
      { totalsByCurrency: {} as Record<string, number>, count: 0, completed: 0, pending: 0 },
    );
  }, [activeCurrency, filtered]);
  const summaryCurrencies = useMemo(
    () =>
      Object.entries(totals.totalsByCurrency)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => ({
          currency,
          amount,
        })),
    [totals.totalsByCurrency],
  );
  const errorText = isError
    ? extractApiErrorMessage(error, 'Failed to load airtime history.')
    : null;

  const handleCopy = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedTrx(value);
      setTimeout(() => setCopiedTrx(null), 1500);
    } catch {
      setCopiedTrx(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Airtime History" subtitle="Track all top ups" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.summaryCard}>
          {summaryCurrencies.map((item) => (
            <View key={item.currency} style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Total Recharge ({item.currency})</Text>
              <Text style={styles.summaryValue}>{formatCurrencyAmount(item.amount, item.currency as any)}</Text>
            </View>
          ))}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Transactions</Text>
            <Text style={styles.summaryValue}>{totals.count}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Completed</Text>
            <Text style={styles.summaryValue}>{totals.completed}</Text>
          </View>
        </Card>

        <Card>
          <Input
            label="Search"
            placeholder="Transaction ID, operator, recipient"
            value={search}
            onChangeText={setSearch}
          />
          <View style={styles.filterRow}>
            {statusFilters.map((filter) => (
              <Chip
                key={filter}
                label={filter}
                selected={statusFilter === filter}
                onPress={() => setStatusFilter(filter)}
              />
            ))}
          </View>
        </Card>

        <Card>
          {isLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Loading airtime history...</Text>
            </View>
          ) : null}
          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
          {!isLoading && !filtered.length ? (
            <View style={styles.emptyWrap}>
              <AppIcon ionicon="cellular-outline" size={24} color={colors.primary} />
              <Text style={styles.emptyTitle}>No airtime transactions yet</Text>
              <Text style={styles.emptySubtitle}>Completed top ups will appear here.</Text>
            </View>
          ) : null}
          {filtered.map((item) => {
            const tone = statusTone(item.status);
            const providerTone = statusTone(item.providerStatus ?? item.status);
            return (
              <Pressable
                key={`${item.trx}-${item.createdAt}`}
                style={styles.historyCard}
                onPress={() => navigation.navigate('AirtimeRechargeDetailsScreen', { record: item })}
              >
                <View style={styles.rowTop}>
                  <View style={styles.identityWrap}>
                    <View style={styles.operatorIconWrap}>
                      <AppIcon ionicon="phone-portrait-outline" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.identityBody}>
                      <View style={styles.operatorHeaderRow}>
                        <Text style={styles.operatorName}>{item.operatorName}</Text>
                        {item.countryCode ? (
                          <View style={styles.countryChip}>
                            <Text style={styles.countryChipText}>{item.countryCode}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.recipientText}>{item.recipient}</Text>
                      <Text style={styles.metaText}>{item.createdAt}</Text>
                    </View>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={styles.amountText}>
                      -{formatCurrencyAmount(item.walletAmount ?? item.amount, (item.walletCurrency ?? activeCurrency) as any)}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        tone === 'success'
                          ? styles.statusSuccess
                          : tone === 'warning'
                            ? styles.statusWarning
                            : styles.statusDanger,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          tone === 'success'
                            ? styles.statusSuccessText
                            : tone === 'warning'
                              ? styles.statusWarningText
                              : styles.statusDangerText,
                        ]}
                      >
                        {item.statusText}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.providerRow}>
                  <View
                    style={[
                      styles.providerBadge,
                      providerTone === 'success'
                        ? styles.providerBadgeSuccess
                        : providerTone === 'warning'
                          ? styles.providerBadgeWarning
                          : styles.providerBadgeDanger,
                    ]}
                  >
                    <AppIcon
                      ionicon={
                        providerTone === 'success'
                          ? 'checkmark-circle-outline'
                          : providerTone === 'warning'
                            ? 'time-outline'
                            : 'alert-circle-outline'
                      }
                      size={13}
                      color={
                        providerTone === 'success'
                          ? colors.success
                          : providerTone === 'warning'
                            ? colors.warning
                            : colors.danger
                      }
                    />
                    <Text
                      style={[
                        styles.providerBadgeText,
                        providerTone === 'success'
                          ? styles.providerBadgeTextSuccess
                          : providerTone === 'warning'
                            ? styles.providerBadgeTextWarning
                            : styles.providerBadgeTextDanger,
                      ]}
                    >
                      {item.providerStatus ?? item.status}
                    </Text>
                  </View>
                  {item.providerRequestAmount && item.providerRequestCurrency ? (
                    <Text style={styles.providerRequestText} numberOfLines={1}>
                      Top-up: {formatCurrencyAmount(item.providerRequestAmount, item.providerRequestCurrency as any)}
                    </Text>
                  ) : null}
                  {item.providerTransactionId ? (
                    <Text style={styles.providerRefText} numberOfLines={1}>
                      Provider Ref: {item.providerTransactionId}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.rowBottom}>
                  <View style={styles.referenceBlock}>
                    <Text style={styles.referenceLabel}>Transaction ID</Text>
                    <Text style={styles.trxText} numberOfLines={1}>
                      {item.trx}
                    </Text>
                  </View>
                  <View style={styles.actionButtons}>
                    <Pressable style={styles.inlineButton} onPress={() => handleCopy(item.trx)}>
                      <AppIcon
                        ionicon={copiedTrx === item.trx ? 'checkmark' : 'copy-outline'}
                        size={14}
                        color={copiedTrx === item.trx ? colors.success : colors.primary}
                      />
                      <Text style={styles.inlineButtonText}>
                        {copiedTrx === item.trx ? 'Copied' : 'Copy'}
                      </Text>
                    </Pressable>
                    {isRetryable(item.status) ? (
                      <Pressable
                        style={styles.inlineButton}
                        onPress={() =>
                          navigation.navigate('AirtimeRechargeScreen', {
                            preset: {
                              seed: Date.now(),
                              countryCode: item.countryCode ?? undefined,
                              phoneNumber: item.recipient,
                              amount: item.amount,
                              operatorId: item.operatorId ?? undefined,
                              operatorName: item.operatorName,
                              verificationHash: item.verificationHash ?? undefined,
                            },
                          })
                        }
                      >
                        <AppIcon ionicon="refresh-outline" size={14} color={colors.primary} />
                        <Text style={styles.inlineButtonText}>Retry</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
    },
    summaryCard: {
      marginBottom: spacing.m,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.s,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    summaryLabel: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    summaryValue: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: spacing.xs,
    },
    loadingWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.m,
    },
    loadingText: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    errorText: {
      marginBottom: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.warning,
    },
    emptyWrap: {
      alignItems: 'center',
      paddingVertical: spacing.l,
      gap: spacing.xs,
    },
    emptyTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    emptySubtitle: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    historyCard: {
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 14,
      padding: spacing.m,
      marginBottom: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    rowTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    identityWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      minWidth: 0,
    },
    operatorIconWrap: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    identityBody: {
      flex: 1,
      minWidth: 0,
    },
    operatorHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    rowRight: {
      alignItems: 'flex-end',
      gap: spacing.xs,
    },
    operatorName: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      flexShrink: 1,
    },
    countryChip: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 3,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    countryChipText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
    recipientText: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    metaText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    amountText: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.danger,
    },
    statusBadge: {
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 2,
    },
    statusBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    statusSuccess: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(34,197,94,0.14)',
    },
    statusSuccessText: {
      color: colors.success,
    },
    statusWarning: {
      backgroundColor: isDark ? 'rgba(245,158,11,0.2)' : 'rgba(245,158,11,0.14)',
    },
    statusWarningText: {
      color: colors.warning,
    },
    statusDanger: {
      backgroundColor: isDark ? 'rgba(239,68,68,0.2)' : 'rgba(239,68,68,0.14)',
    },
    statusDangerText: {
      color: colors.danger,
    },
    providerRow: {
      marginTop: spacing.s,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    providerBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
    },
    providerBadgeSuccess: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.16)' : '#ECFDF5',
      borderColor: isDark ? 'rgba(34,197,94,0.35)' : '#BBF7D0',
    },
    providerBadgeWarning: {
      backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : '#FFFBEB',
      borderColor: isDark ? 'rgba(245,158,11,0.3)' : '#FDE68A',
    },
    providerBadgeDanger: {
      backgroundColor: isDark ? 'rgba(239,68,68,0.16)' : '#FEF2F2',
      borderColor: isDark ? 'rgba(239,68,68,0.3)' : '#FECACA',
    },
    providerBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    providerBadgeTextSuccess: {
      color: colors.success,
    },
    providerBadgeTextWarning: {
      color: colors.warning,
    },
    providerBadgeTextDanger: {
      color: colors.danger,
    },
    providerRefText: {
      flex: 1,
      textAlign: 'right',
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    providerRequestText: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    rowBottom: {
      marginTop: spacing.s,
      paddingTop: spacing.s,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    referenceBlock: {
      flex: 1,
      minWidth: 0,
    },
    referenceLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginBottom: 2,
    },
    trxText: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    actionButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    inlineButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
    },
    inlineButtonText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
  });
