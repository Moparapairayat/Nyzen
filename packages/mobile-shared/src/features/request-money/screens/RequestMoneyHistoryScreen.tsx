import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { ActionButton, HeaderIconButton, PageHeader, UserAvatar, fonts, radius, spacing } from '../../../ui';
import { requestMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import {
  type RequestStatus,
  STATUS_LABELS,
  expiresIn,
  firstName,
  formatDateTime,
  requestStatus,
  statusTone,
  timeAgo,
} from '../requestKit';

type Tab = 'sent' | 'received';
type Filter = 'all' | RequestStatus;

type Row = {
  id: string;
  reference: string;
  amount: number;
  currency: string;
  status: RequestStatus;
  name: string;
  identifier: string;
  avatar?: string;
  note: string;
  createdAt?: string;
  expiresAt?: string;
  /** When the other person opened the request; set once the server tracks it. */
  seenAt?: string;
  actionable: boolean;
  raw: Record<string, any>;
};

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'paid', label: 'Paid' },
  { key: 'declined', label: 'Declined' },
  { key: 'expired', label: 'Expired' },
];

/** Every request in one place: what you asked for, and what others asked of you. */
export function RequestMoneyHistoryScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeCurrency = getActiveCurrency();

  const [tab, setTab] = useState<Tab>(route.params?.tab === 'received' ? 'received' : 'sent');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Row | null>(null);
  const [copied, setCopied] = useState(false);

  // Opened again from elsewhere with a tab in mind.
  useEffect(() => {
    if (route.params?.tab === 'received' || route.params?.tab === 'sent') setTab(route.params.tab);
  }, [route.params?.tab, route.params?.at]);

  const sentQuery = useQuery({
    queryKey: ['request-money-history'],
    queryFn: () => requestMoneyApi.getRequestMoneyHistory(),
  });
  const receivedQuery = useQuery({
    queryKey: ['request-money-received-history'],
    queryFn: () => walletApi.getReceivedRequestHistory(),
  });

  const mapRows = (rows: any[], direction: Tab): Row[] =>
    rows.map((row, index) => {
      const party =
        (direction === 'received' ? row?.requester : row?.recipient) ??
        (row?.counterparty && typeof row.counterparty === 'object' ? row.counterparty : {});
      const identifier = String(party?.identifier ?? party?.username ?? party?.mobile ?? '').trim();
      const status = requestStatus(row?.status);
      return {
        id: String(row?.id ?? `request-${index}`),
        reference: String(row?.reference ?? row?.trx ?? '').trim(),
        amount: Number(row?.amount ?? row?.final_amount ?? 0) || 0,
        currency: String(row?.currency ?? activeCurrency).toUpperCase(),
        status,
        name: String(party?.display_name ?? '').trim() || identifier || String(row?.details ?? 'NyZen user'),
        identifier,
        avatar: String(party?.avatar_url ?? '').trim() || undefined,
        note: String(row?.note ?? '').trim(),
        createdAt: typeof row?.created_at === 'string' ? row.created_at : undefined,
        expiresAt: typeof row?.expires_at === 'string' ? row.expires_at : undefined,
        seenAt: typeof row?.seen_at === 'string' && row.seen_at ? row.seen_at : undefined,
        actionable: direction === 'received' && Boolean(row?.is_actionable ?? status === 'pending'),
        raw: row && typeof row === 'object' ? row : {},
      };
    });

  const sentRows = useMemo(
    () => mapRows(Array.isArray(sentQuery.data?.request_moneys) ? sentQuery.data.request_moneys : [], 'sent'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sentQuery.data, activeCurrency],
  );
  const receivedRows = useMemo(
    () =>
      mapRows(
        Array.isArray(receivedQuery.data?.requested_moneys) ? receivedQuery.data.requested_moneys : [],
        'received',
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [receivedQuery.data, activeCurrency],
  );

  const rows = tab === 'sent' ? sentRows : receivedRows;
  const visible = filter === 'all' ? rows : rows.filter((row) => row.status === filter);
  const query = tab === 'sent' ? sentQuery : receivedQuery;
  const waitingOnYou = receivedRows.filter((row) => row.actionable);
  const waitingOnOthers = sentRows.filter((row) => row.status === 'pending');

  // What is still open, per currency, e.g. "$40.00 · ৳1,500.00".
  const openTotal = (list: Row[]) => {
    const sums = new Map<string, number>();
    list.forEach((row) => sums.set(row.currency, (sums.get(row.currency) ?? 0) + row.amount));
    return [...sums.entries()].map(([code, sum]) => formatCurrencyAmount(sum, code as any)).join(' · ');
  };

  const openRow = (row: Row) => {
    haptics.select();
    if (tab === 'received') {
      navigation.navigate('RequestMoneyApproveScreen', { request: row.raw });
      return;
    }
    setCopied(false);
    setOpen(row);
  };

  const copyReference = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      haptics.select();
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const renderEmpty = (icon: AppIconName, title: string, body: string) => (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <AppIcon name={icon} size={26} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Requests"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton
            icon="request"
            label="New request"
            onPress={() => navigation.navigate('RequestMoneyScreen')}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void Promise.all([sentQuery.refetch(), receivedQuery.refetch()])}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.segment}>
          {(['sent', 'received'] as Tab[]).map((key) => {
            const active = tab === key;
            const count = key === 'received' ? waitingOnYou.length : 0;
            return (
              <Pressable
                key={key}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
                onPress={() => {
                  haptics.select();
                  setTab(key);
                  setFilter('all');
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {key === 'sent' ? 'You asked' : 'Asked of you'}
                </Text>
                {count > 0 ? (
                  <View style={styles.segmentBadge}>
                    <Text style={styles.segmentBadgeText}>{count}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {tab === 'received' && waitingOnYou.length > 0 ? (
          <View style={[styles.summary, styles.summaryWarn]}>
            <View style={styles.summaryDot} />
            <Text style={styles.summaryText}>
              <Text style={styles.summaryStrong}>{waitingOnYou.length} waiting on you</Text>
              {`  ·  ${openTotal(waitingOnYou)}`}
            </Text>
          </View>
        ) : null}
        {tab === 'sent' && waitingOnOthers.length > 0 ? (
          <View style={styles.summary}>
            <AppIcon name="clock" size={15} color={colors.primary} weight="fill" />
            <Text style={styles.summaryText}>
              <Text style={styles.summaryStrong}>{openTotal(waitingOnOthers)}</Text>
              {` still to come in from ${waitingOnOthers.length} ${waitingOnOthers.length === 1 ? 'person' : 'people'}`}
            </Text>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
          style={styles.filtersWrap}
        >
          {FILTERS.map((item) => {
            const active = filter === item.key;
            const count = item.key === 'all' ? rows.length : rows.filter((row) => row.status === item.key).length;
            return (
              <Pressable
                key={item.key}
                style={[styles.filterChip, active && styles.filterChipOn]}
                onPress={() => {
                  haptics.select();
                  setFilter(item.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterText, active && styles.filterTextOn]}>
                  {item.label}
                  {count > 0 ? ` ${count}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.listCard}>
          {query.isLoading
            ? [0, 1, 2].map((item) => (
                <View key={item} style={[styles.row, item > 0 && styles.rowDivider]}>
                  <View style={styles.skeletonAvatar} />
                  <View style={styles.rowText}>
                    <View style={[styles.skeletonBar, { width: '55%' }]} />
                    <View style={[styles.skeletonBar, styles.skeletonThin, { width: '35%' }]} />
                  </View>
                </View>
              ))
            : visible.length === 0
              ? filter !== 'all'
                ? renderEmpty(
                    'filter',
                    `No ${STATUS_LABELS[filter as RequestStatus].toLowerCase()} requests`,
                    'Try another filter.',
                  )
                : tab === 'sent'
                  ? renderEmpty('request', 'No requests yet', 'Ask someone to pay you back and it will show up here.')
                  : renderEmpty('bell', 'Nothing asked of you', 'When someone asks you to pay, it will show up here.')
              : visible.map((row, index) => {
                  const tone = statusTone(row.status, colors, isDark);
                  const sub = row.note || row.identifier || 'NyZen user';
                  return (
                    <Pressable
                      key={row.id}
                      style={({ pressed }) => [
                        styles.row,
                        index > 0 && styles.rowDivider,
                        pressed && styles.rowPressed,
                      ]}
                      onPress={() => openRow(row)}
                      accessibilityRole="button"
                      accessibilityLabel={`${row.name}, ${formatCurrencyAmount(row.amount, row.currency as any)}, ${STATUS_LABELS[row.status]}`}
                    >
                      <UserAvatar
                        user={{ avatar: row.avatar }}
                        name={row.name}
                        size={46}
                        imageSize={46}
                        preferInitials
                      />
                      <View style={styles.rowText}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {row.name}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {sub} · {timeAgo(row.createdAt)}
                          {tab === 'sent' && row.status === 'pending' && row.seenAt ? ' · Seen' : ''}
                        </Text>
                      </View>
                      <View style={styles.rowEnd}>
                        <Text
                          style={[
                            styles.rowAmount,
                            row.status === 'paid' && tab === 'sent' && { color: colors.success },
                          ]}
                        >
                          {row.status === 'paid' ? (tab === 'sent' ? '+' : '−') : ''}
                          {formatCurrencyAmount(row.amount, row.currency as any)}
                        </Text>
                        {row.actionable ? (
                          <View style={styles.payPill}>
                            <Text style={styles.payPillText}>Pay</Text>
                          </View>
                        ) : (
                          <View style={[styles.statusPill, { backgroundColor: tone.soft }]}>
                            <Text style={[styles.statusText, { color: tone.color }]}>{STATUS_LABELS[row.status]}</Text>
                          </View>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
        </View>

        {!query.isLoading && tab === 'sent' && rows.length === 0 ? (
          <View style={styles.cta}>
            <ActionButton label="Request money" onPress={() => navigation.navigate('RequestMoneyScreen')} />
          </View>
        ) : null}
      </ScrollView>

      <Modal
        visible={open !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setOpen(null)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(null)} accessibilityLabel="Close" />
          {open ? (
            <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHead}>
                <UserAvatar user={{ avatar: open.avatar }} name={open.name} size={56} imageSize={56} preferInitials />
                <Text style={styles.sheetLabel}>You asked {firstName(open.name)} for</Text>
                <Text style={styles.sheetAmount}>{formatCurrencyAmount(open.amount, open.currency as any)}</Text>
                <View style={[styles.statusPill, { backgroundColor: statusTone(open.status, colors, isDark).soft }]}>
                  <Text style={[styles.statusText, { color: statusTone(open.status, colors, isDark).color }]}>
                    {open.status === 'pending' && open.expiresAt
                      ? expiresIn(open.expiresAt)
                      : STATUS_LABELS[open.status]}
                  </Text>
                </View>
                {open.status === 'pending' ? (
                  <View style={styles.seenRow}>
                    <AppIcon
                      name={open.seenAt ? 'eye' : 'eyeOff'}
                      size={14}
                      color={open.seenAt ? colors.primary : colors.muted}
                    />
                    <Text style={[styles.seenText, open.seenAt && { color: colors.primary }]}>
                      {open.seenAt
                        ? `Seen by ${firstName(open.name)} ${timeAgo(open.seenAt).toLowerCase()}`
                        : `${firstName(open.name)} hasn't opened it yet`}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.sheetCard}>
                {open.identifier ? (
                  <View style={[styles.detail, styles.detailFirst]}>
                    <Text style={styles.detailLabel}>Asked</Text>
                    <Text style={styles.detailValue}>{open.identifier}</Text>
                  </View>
                ) : null}
                {open.note ? (
                  <View style={[styles.detail, !open.identifier && styles.detailFirst]}>
                    <Text style={styles.detailLabel}>Note</Text>
                    <Text style={[styles.detailValue, styles.detailNote]} numberOfLines={2}>
                      {open.note}
                    </Text>
                  </View>
                ) : null}
                <View style={[styles.detail, !open.identifier && !open.note && styles.detailFirst]}>
                  <Text style={styles.detailLabel}>Sent</Text>
                  <Text style={styles.detailValue}>{formatDateTime(open.createdAt)}</Text>
                </View>
                {open.reference ? (
                  <View style={styles.detail}>
                    <Text style={styles.detailLabel}>Reference</Text>
                    <Pressable
                      style={styles.copyRow}
                      onPress={() => void copyReference(open.reference)}
                      accessibilityRole="button"
                      accessibilityLabel="Copy reference"
                      hitSlop={6}
                    >
                      <Text style={styles.detailValue} numberOfLines={1}>
                        {open.reference}
                      </Text>
                      <AppIcon
                        name={copied ? 'check' : 'copy'}
                        size={15}
                        color={copied ? colors.success : colors.primary}
                      />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {open.status === 'pending' ? (
                <ActionButton
                  label="Show as QR"
                  onPress={() => {
                    const row = open;
                    setOpen(null);
                    navigation.navigate('MyQrCodeScreen', {
                      flow: 'request_money',
                      amount: row.amount,
                      note: row.note,
                      contactName: row.name,
                    });
                  }}
                />
              ) : (
                <ActionButton
                  label="Ask again"
                  onPress={() => {
                    setOpen(null);
                    navigation.navigate('RequestMoneyScreen');
                  }}
                />
              )}
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    segment: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      padding: 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    segmentItem: {
      flex: 1,
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: radius.m,
    },
    segmentItemActive: {
      backgroundColor: colors.surface,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0 : 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: isDark ? 0 : 2,
    },
    segmentText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    segmentTextActive: {
      color: colors.text,
    },
    segmentBadge: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 5,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
    },
    segmentBadgeText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    summary: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    summaryWarn: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FEF3C7',
    },
    summaryDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.warning,
    },
    summaryText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    summaryStrong: {
      fontFamily: fonts.bold,
    },
    filtersWrap: {
      marginTop: spacing.m,
      marginHorizontal: -spacing.m,
      flexGrow: 0,
    },
    filters: {
      gap: spacing.s,
      paddingHorizontal: spacing.m,
    },
    filterChip: {
      height: 34,
      paddingHorizontal: spacing.m - 2,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    filterChipOn: {
      backgroundColor: colors.text,
      borderColor: colors.text,
    },
    filterText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    filterTextOn: {
      color: colors.background,
    },
    listCard: {
      marginTop: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.s + 6,
      paddingVertical: spacing.s + 4,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    rowName: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowEnd: {
      alignItems: 'flex-end',
      gap: 4,
    },
    rowAmount: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusPill: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    payPill: {
      paddingHorizontal: 12,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    payPillText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    skeletonAvatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      alignItems: 'center',
      paddingVertical: spacing.xl,
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    cta: {
      marginTop: spacing.l,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetHead: {
      alignItems: 'center',
    },
    sheetLabel: {
      marginTop: spacing.s + 4,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    sheetAmount: {
      marginTop: 2,
      marginBottom: spacing.s,
      fontSize: 34,
      lineHeight: 42,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    seenRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    seenText: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetCard: {
      marginTop: spacing.m,
      marginBottom: spacing.l,
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    detail: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.m,
      paddingVertical: spacing.s + 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    detailFirst: {
      borderTopWidth: 0,
    },
    detailLabel: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    detailValue: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'right',
    },
    detailNote: {
      fontFamily: fonts.italic,
    },
    copyRow: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
  });
