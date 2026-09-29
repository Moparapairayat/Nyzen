import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { HeaderIconButton, PageHeader, fonts, radius, spacing } from '../../../ui';
import { notificationsApi } from '../api';
import { extractApiErrorMessage, extractList } from '../../../lib/api/helpers';
import type { NotificationItem } from '../../../lib/api/types';
import { formatCurrencyAmount } from '../../../lib/money/currencyStore';
import { haptics } from '../../../lib/device/haptics';
import { linkFromMeta } from '../../../app/navigation/notificationLinks';
import { useTheme } from '../../../lib/hooks/useTheme';
import { parseTxDate, txClock, txDayLabel } from '../../transactions/txFormat';
import { railLabel } from '../../accounts/accountKit';

type FilterKey = 'all' | 'unread' | 'money' | 'security' | 'offers' | 'updates';
type Group = 'money' | 'security' | 'offers' | 'updates';
type Kind = 'in' | 'out' | 'request' | 'statement' | 'card' | 'security' | 'offer' | 'update';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'money', label: 'Money' },
  { key: 'security', label: 'Security' },
  { key: 'offers', label: 'Offers' },
  { key: 'updates', label: 'Updates' },
];

const metaOf = (item: NotificationItem): Record<string, any> =>
  item.meta && typeof item.meta === 'object' && !Array.isArray(item.meta) ? item.meta : {};

/** What a notification is about, from its type, meta and words. */
function kindOf(item: NotificationItem): Kind {
  const meta = metaOf(item);
  const type = String(item.type ?? meta.type ?? '').toLowerCase();
  const category = String(item.category ?? meta.category ?? '').toLowerCase();
  const text = `${item.title ?? ''} ${item.message ?? ''}`.toLowerCase();
  const direction = String(meta.direction ?? '').toLowerCase();

  if (type.startsWith('statement')) return 'statement';
  if (type.startsWith('account_details')) return 'update';
  if (type.startsWith('request_')) return type === 'request_paid' ? 'in' : 'request';
  if (
    /(login|password|pin|security|two_factor|biometric|device|kyc|verification)/.test(type) ||
    category === 'security'
  )
    return 'security';
  if (/sign.?in|password|pin|security|new device|biometric/.test(text)) return 'security';
  if (/(offer|reward|coupon|promo|cashback|discount)/.test(type) || ['offers', 'promo', 'marketing'].includes(category))
    return 'offer';
  if (meta.card_id || /card/.test(type)) return 'card';
  if (direction === 'credit' || /(receive|received|add_money|top_up|deposit|credited|refund|redeemed)/.test(type))
    return 'in';
  if (
    direction === 'debit' ||
    /(send|bill|airtime|payment|withdraw|transfer|remittance|mfs|microfinance|donation|education|gift|loan)/.test(
      type,
    ) ||
    category === 'transactions'
  )
    return 'out';
  if (/received|added to your wallet|credited/.test(text)) return 'in';
  if (/sent|paid|payment|transfer|bill|recharge/.test(text)) return 'out';
  return 'update';
}

const groupOf = (kind: Kind): Group =>
  kind === 'security'
    ? 'security'
    : kind === 'offer'
      ? 'offers'
      : kind === 'update' || kind === 'statement'
        ? 'updates'
        : 'money';

const ICONS: Record<Kind, AppIconName> = {
  in: 'incoming',
  out: 'outgoing',
  request: 'request',
  statement: 'statement',
  card: 'card',
  security: 'shieldCheck',
  offer: 'giftCard',
  update: 'bell',
};

/** A short action shown on notifications that ask for something. */
function actionOf(item: NotificationItem, kind: Kind): string | null {
  const type = String(item.type ?? metaOf(item).type ?? '').toLowerCase();
  if (type === 'request_received' && !item.read_at) return 'Review';
  if (type === 'account_details_ready') return 'Share';
  if (type === 'account_details_declined' && !item.read_at) return 'View';
  if (kind === 'statement') return 'View';
  if (kind === 'security' && !item.read_at) return 'Check';
  return null;
}

function amountOf(item: NotificationItem): { amount: number; currency: string } | null {
  const meta = metaOf(item);
  const amount = Number(meta.amount ?? meta.net_amount ?? meta.total_amount);
  const currency = String(meta.currency ?? meta.balance_currency ?? '')
    .trim()
    .toUpperCase();
  return Number.isFinite(amount) && amount > 0 && currency ? { amount, currency } : null;
}

function statusOf(item: NotificationItem): { label: string; tone: 'ok' | 'wait' | 'bad' } | null {
  const status = String(metaOf(item).status ?? '')
    .trim()
    .toLowerCase();
  if (!status) return null;
  if (/fail|reject|declin|cancel|error|expired/.test(status))
    return { label: status.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), tone: 'bad' };
  if (/pend|process|review|initiat|hold/.test(status)) return { label: 'Pending', tone: 'wait' };
  return null;
}

/** Everything the app has told you, grouped by day, each one opening what it is about. */
export function NotificationScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['notifications', 'feed'],
    queryFn: () => notificationsApi.getNotifications({ filter: 'all', category: 'all', limit: 120 }),
  });

  const notifications = useMemo(() => extractList<NotificationItem>(data, 'notifications'), [data]);
  const unread = notifications.filter((item) => !item.read_at).length;

  const kinds = useMemo(() => new Map(notifications.map((item) => [item.id, kindOf(item)])), [notifications]);
  const counts = useMemo(() => {
    const out: Record<FilterKey, number> = {
      all: notifications.length,
      unread,
      money: 0,
      security: 0,
      offers: 0,
      updates: 0,
    };
    notifications.forEach((item) => {
      out[groupOf(kinds.get(item.id) ?? 'update')] += 1;
    });
    return out;
  }, [kinds, notifications, unread]);

  const visible = notifications.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !item.read_at;
    return groupOf(kinds.get(item.id) ?? 'update') === filter;
  });

  const days = useMemo(() => {
    const out: Array<{ title: string; items: NotificationItem[] }> = [];
    visible.forEach((item) => {
      const title = item.created_at ? txDayLabel(parseTxDate(item.created_at)) : 'Earlier';
      const last = out[out.length - 1];
      if (last && last.title === title) last.items.push(item);
      else out.push({ title, items: [item] });
    });
    return out;
  }, [visible]);

  const markRead = useMutation({
    mutationFn: (id: string | number) => notificationsApi.markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAll = useMutation({
    mutationFn: () => notificationsApi.markAllNotificationsRead(),
    onSuccess: () => {
      haptics.success();
      return queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (failure) => setError(extractApiErrorMessage(failure, 'Could not mark them as read.')),
  });

  const open = (item: NotificationItem) => {
    haptics.select();
    const link = linkFromMeta(metaOf(item));
    if (link) navigation.navigate(link.screen, { ...(link.params ?? {}), at: Date.now() });
    if (!item.read_at && !markRead.isPending) markRead.mutate(item.id);
  };

  const tones: Record<Kind, { fg: string; bg: string }> = {
    in: { fg: colors.success, bg: isDark ? 'rgba(52,211,153,0.14)' : '#E3F4E8' },
    out: { fg: colors.text, bg: colors.surfaceAlt },
    request: { fg: colors.primary, bg: colors.primarySoft },
    statement: { fg: colors.primary, bg: colors.primarySoft },
    card: { fg: isDark ? '#A5B4FC' : '#4F46E5', bg: isDark ? 'rgba(129,140,248,0.16)' : '#EEF0FF' },
    security: { fg: isDark ? colors.warning : '#B45309', bg: isDark ? 'rgba(251,191,36,0.14)' : '#FEF3C7' },
    offer: { fg: isDark ? '#F9A8D4' : '#BE185D', bg: isDark ? 'rgba(244,114,182,0.14)' : '#FCE7F3' },
    update: { fg: colors.body, bg: colors.surfaceAlt },
  };

  const renderRow = (item: NotificationItem, index: number) => {
    const kind = kinds.get(item.id) ?? 'update';
    const tone = tones[kind];
    const isUnread = !item.read_at;
    const date = parseTxDate(item.created_at ?? undefined);
    const when = date ? txClock(date) : (item.created_at_diff ?? '');
    const money = amountOf(item);
    const status = statusOf(item);
    const action = actionOf(item, kind);
    const linked = Boolean(linkFromMeta(metaOf(item)));
    // A bank transfer into issued account details shows the rail it came over.
    const rail = kind === 'in' ? railLabel(metaOf(item).rail ?? metaOf(item).payment_rail) : '';
    const type = String(item.type ?? metaOf(item).type ?? '').toLowerCase();
    const icon: AppIconName =
      rail || type === 'bank_transfer_received' || type.startsWith('account_details') ? 'bankAccount' : ICONS[kind];

    return (
      <Pressable
        key={item.id}
        style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.pressed]}
        onPress={() => open(item)}
        accessibilityRole="button"
        accessibilityLabel={`${isUnread ? 'Unread. ' : ''}${item.title ?? ''}. ${item.message ?? ''}`}
      >
        <View style={[styles.icon, { backgroundColor: tone.bg }]}>
          <AppIcon name={icon} size={20} color={tone.fg} weight={kind === 'security' ? 'fill' : 'regular'} />
          {isUnread ? <View style={styles.unreadDot} /> : null}
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, isUnread && styles.titleUnread]} numberOfLines={1}>
              {item.title ?? 'NyZen'}
            </Text>
            <Text style={styles.time}>{when}</Text>
          </View>
          <Text style={[styles.message, isUnread && styles.messageUnread]} numberOfLines={2}>
            {item.message ?? item.details ?? ''}
          </Text>
          {money || status || action || rail ? (
            <View style={styles.footRow}>
              {money ? (
                <Text style={[styles.amount, kind === 'in' && { color: colors.success }]}>
                  {kind === 'in' ? '+' : kind === 'out' ? '−' : ''}
                  {formatCurrencyAmount(money.amount, money.currency as any)}
                </Text>
              ) : null}
              {rail ? (
                <View style={styles.rail}>
                  <Text style={styles.railText}>via {rail}</Text>
                </View>
              ) : null}
              {status ? (
                <View style={[styles.status, status.tone === 'bad' ? styles.statusBad : styles.statusWait]}>
                  <Text style={[styles.statusText, { color: status.tone === 'bad' ? colors.danger : '#B45309' }]}>
                    {status.label}
                  </Text>
                </View>
              ) : null}
              <View style={styles.spacer} />
              {action ? (
                <View style={styles.action}>
                  <Text style={styles.actionText}>{action}</Text>
                </View>
              ) : linked ? (
                <AppIcon name="chevronRight" size={14} color={colors.muted} weight="bold" />
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Notifications"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <HeaderIconButton
            icon="settings"
            label="Notification settings"
            onPress={() => navigation.navigate('NotificationSettingsScreen')}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {unread > 0 ? (
              <>
                <Text style={styles.summaryStrong}>{unread} unread</Text> of {notifications.length}
              </>
            ) : notifications.length ? (
              "You're all caught up"
            ) : (
              ' '
            )}
          </Text>
          {unread > 0 ? (
            <Pressable
              onPress={() => markAll.mutate()}
              disabled={markAll.isPending}
              hitSlop={8}
              accessibilityRole="button"
              style={styles.markAll}
            >
              {markAll.isPending ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <AppIcon name="checkDouble" size={16} color={colors.primary} />
                  <Text style={styles.markAllText}>Mark all read</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filtersWrap}
          contentContainerStyle={styles.filters}
        >
          {FILTERS.map((item) => {
            const active = filter === item.key;
            const count = counts[item.key];
            if (item.key !== 'all' && item.key !== 'unread' && count === 0) return null;
            return (
              <Pressable
                key={item.key}
                style={[styles.chip, active && styles.chipOn]}
                onPress={() => {
                  haptics.select();
                  setFilter(item.key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextOn]}>{item.label}</Text>
                {count > 0 ? (
                  <View
                    style={[
                      styles.chipCount,
                      active && styles.chipCountOn,
                      item.key === 'unread' && styles.chipCountHot,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipCountText,
                        active && styles.chipCountTextOn,
                        item.key === 'unread' && styles.chipCountTextHot,
                      ]}
                    >
                      {count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {isLoading ? (
          <View style={styles.card}>
            {[0, 1, 2, 3].map((item) => (
              <View key={item} style={[styles.row, item > 0 && styles.rowDivider]}>
                <View style={[styles.icon, { backgroundColor: colors.surfaceAlt }]} />
                <View style={styles.body}>
                  <View style={[styles.skeleton, { width: '60%' }]} />
                  <View style={[styles.skeleton, styles.skeletonThin, { width: '85%' }]} />
                </View>
              </View>
            ))}
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <AppIcon name={filter === 'unread' ? 'checkDouble' : 'bell'} size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {filter === 'unread' ? 'Nothing unread' : filter === 'all' ? 'No notifications yet' : 'Nothing here'}
            </Text>
            <Text style={styles.emptyBody}>
              {filter === 'all'
                ? 'Payments, requests, security alerts and statements will show up here.'
                : filter === 'unread'
                  ? "You've read everything. Nice."
                  : 'Try All to see everything.'}
            </Text>
          </View>
        ) : (
          days.map((day) => (
            <View key={day.title}>
              <Text style={styles.dayTitle}>{day.title}</Text>
              <View style={styles.card}>{day.items.map(renderRow)}</View>
            </View>
          ))
        )}
      </ScrollView>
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
    pressed: {
      opacity: 0.7,
    },
    summary: {
      marginTop: spacing.xs,
      minHeight: 32,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    summaryText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summaryStrong: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    markAll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 28,
    },
    markAllText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    error: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    filtersWrap: {
      marginTop: spacing.s + 4,
      marginHorizontal: -spacing.m,
      flexGrow: 0,
    },
    filters: {
      gap: spacing.s,
      paddingHorizontal: spacing.m,
    },
    chip: {
      height: 36,
      paddingHorizontal: spacing.m - 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipOn: {
      backgroundColor: colors.text,
      borderColor: colors.text,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chipTextOn: {
      color: colors.background,
    },
    chipCount: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 5,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    chipCountOn: {
      backgroundColor: isDark ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.2)',
    },
    chipCountHot: {
      backgroundColor: colors.danger,
    },
    chipCountText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    chipCountTextOn: {
      color: colors.background,
    },
    chipCountTextHot: {
      color: colors.white,
    },
    dayTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    card: {
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.s + 6,
      paddingVertical: spacing.s + 6,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    icon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadDot: {
      position: 'absolute',
      top: -2,
      right: -2,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.primary,
      borderWidth: 2,
      borderColor: colors.surface,
    },
    body: {
      flex: 1,
      minWidth: 0,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    title: {
      flex: 1,
      fontSize: 15,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    titleUnread: {
      fontFamily: fonts.bold,
    },
    time: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    message: {
      marginTop: 3,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    messageUnread: {
      color: colors.body,
    },
    footRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    amount: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rail: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    railText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    status: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.max,
    },
    statusWait: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7',
    },
    statusBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.16)' : '#FDECEC',
    },
    statusText: {
      fontSize: 11,
      fontFamily: fonts.bold,
    },
    spacer: {
      flex: 1,
    },
    action: {
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    actionText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    skeleton: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      marginTop: spacing.xl,
      alignItems: 'center',
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
  });
