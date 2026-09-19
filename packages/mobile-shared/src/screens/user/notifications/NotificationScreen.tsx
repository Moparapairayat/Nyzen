import React, { useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage, extractList } from '../../../services/ui/helpers';
import type { NotificationItem } from '../../../services/ui/types';
import { Card, EmptyState, TopBar, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';

type FilterKey = 'all' | 'unread' | 'transactions' | 'security' | 'offers' | 'updates';
type NotificationCategory = 'transactions' | 'security' | 'offers' | 'updates';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'security', label: 'Security' },
  { key: 'offers', label: 'Offers' },
  { key: 'updates', label: 'Updates' },
];

function getMeta(item: NotificationItem): Record<string, any> {
  return item.meta && typeof item.meta === 'object' && !Array.isArray(item.meta) ? item.meta : {};
}

function getCategory(item: NotificationItem): NotificationCategory {
  const meta = getMeta(item);
  const explicit = String(item.category ?? meta.category ?? '')
    .trim()
    .toLowerCase();
  const type = String(item.type ?? meta.type ?? '')
    .trim()
    .toLowerCase();
  const text = `${item.title ?? ''} ${item.message ?? ''} ${item.details ?? ''} ${type}`.toLowerCase();

  if (
    explicit === 'transactions' ||
    /(send_money|receive_money|request_money|add_money|bill_pay|wallet|top_up|airtime|payment)/.test(
      type,
    ) ||
    /payment|pay|transfer|send|receive|cash|add money|bill|top\s?up|airtime|withdraw/.test(text)
  ) {
    return 'transactions';
  }

  if (
    explicit === 'security' ||
    /(login|password|pin|security|two_factor|two-factor|biometric|device)/.test(type) ||
    /login|sign-in|sign in|password|pin|security|device|biometric/.test(text)
  ) {
    return 'security';
  }

  if (
    explicit === 'offers' ||
    explicit === 'promo' ||
    explicit === 'marketing' ||
    /(offer|reward|coupon|promo|cashback|discount)/.test(type) ||
    /offer|reward|coupon|promo|cashback|discount/.test(text)
  ) {
    return 'offers';
  }

  return 'updates';
}

function getCategoryLabel(category: NotificationCategory): string {
  switch (category) {
    case 'transactions':
      return 'Transactions';
    case 'security':
      return 'Security';
    case 'offers':
      return 'Offers';
    default:
      return 'Updates';
  }
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'transactions':
      return 'swap-horizontal-outline';
    case 'security':
      return 'shield-checkmark-outline';
    case 'offers':
      return 'gift-outline';
    default:
      return 'notifications-outline';
  }
}

function formatAmountChip(item: NotificationItem): string | null {
  const meta = getMeta(item);
  const rawAmount = meta.amount ?? meta.net_amount ?? meta.total_amount;
  const rawCurrency = meta.currency ?? meta.balance_currency;
  const amount = Number(rawAmount);
  const currency = String(rawCurrency ?? '')
    .trim()
    .toUpperCase();

  if (!Number.isFinite(amount) || currency === '') {
    return null;
  }

  const decimals = Number.isInteger(amount) ? 0 : 2;
  return `${currency} ${amount.toFixed(decimals)}`;
}

function formatReferenceChip(item: NotificationItem): string | null {
  const meta = getMeta(item);
  const reference = String(
    meta.reference ?? meta.tx_ref ?? meta.provider_reference ?? meta.intent_id ?? '',
  ).trim();

  if (reference === '') {
    return null;
  }

  if (reference.length <= 14) {
    return `Ref ${reference}`;
  }

  return `Ref ${reference.slice(0, 6)}...${reference.slice(-4)}`;
}

function formatStatusChip(item: NotificationItem): string | null {
  const meta = getMeta(item);
  const status = String(meta.status ?? '')
    .trim()
    .toLowerCase();

  if (status === '') {
    return null;
  }

  switch (status) {
    case 'success':
      return 'Success';
    case 'approved':
      return 'Approved';
    case 'pending':
      return 'Pending';
    case 'failed':
      return 'Failed';
    case 'rejected':
      return 'Rejected';
    case 'frozen':
      return 'Frozen';
    case 'in_review':
      return 'In Review';
    default:
      return status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
  }
}

function getEmptyState(filter: FilterKey): { title: string; subtitle: string } {
  switch (filter) {
    case 'unread':
      return {
        title: 'No unread notifications',
        subtitle: "Everything important has already been reviewed.",
      };
    case 'transactions':
      return {
        title: 'No transaction alerts',
        subtitle: 'Payments, transfers, and wallet activity will appear here.',
      };
    case 'security':
      return {
        title: 'No security alerts',
        subtitle: 'Sign-ins, PIN updates, and protection alerts will appear here.',
      };
    case 'offers':
      return {
        title: 'No offers available',
        subtitle: 'Promotional offers and rewards updates will appear here.',
      };
    default:
      return {
        title: 'No notifications',
        subtitle: "You're all caught up.",
      };
  }
}

export function NotificationScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [filter, setFilter] = useState<FilterKey>('all');

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['notifications', 'feed'],
    queryFn: () =>
      userService.getNotifications({
        filter: 'all',
        category: 'all',
        limit: 120,
      }),
  });

  const notifications = useMemo(() => extractList<NotificationItem>(data, 'notifications'), [data]);
  const backendMeta =
    data && typeof data === 'object' && data.meta && typeof data.meta === 'object'
      ? (data.meta as Record<string, any>)
      : null;

  const categoryCounts = useMemo(() => {
    return notifications.reduce(
      (counts, item) => {
        counts[getCategory(item)] += 1;
        return counts;
      },
      {
        transactions: 0,
        security: 0,
        offers: 0,
        updates: 0,
      } as Record<NotificationCategory, number>,
    );
  }, [notifications]);

  const unreadCount = Number.isFinite(Number(backendMeta?.unread))
    ? Number(backendMeta?.unread)
    : notifications.filter((item) => !item.read_at).length;

  const totalCount = Number.isFinite(Number(backendMeta?.total))
    ? Number(backendMeta?.total)
    : notifications.length;

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (filter === 'all') return true;
      if (filter === 'unread') return !item.read_at;
      return getCategory(item) === filter;
    });
  }, [filter, notifications]);

  const grouped = useMemo(() => {
    const unread = filteredNotifications.filter((item) => !item.read_at);
    const read = filteredNotifications.filter((item) => item.read_at);
    return { unread, read };
  }, [filteredNotifications]);

  const markReadMutation = useMutation({
    mutationFn: (id: string | number) => userService.markNotificationRead(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => {
      Alert.alert('Update failed', extractApiErrorMessage(error, 'Could not mark notification as read.'));
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => userService.markAllNotificationsRead(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => {
      Alert.alert('Update failed', extractApiErrorMessage(error, 'Could not mark all notifications as read.'));
    },
  });

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.read_at || markReadMutation.isPending) return;
    await markReadMutation.mutateAsync(item.id);
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0 || markAllMutation.isPending) return;
    Alert.alert('Mark all as read?', 'This will mark all unread notifications as read.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark all',
        onPress: async () => {
          await markAllMutation.mutateAsync();
        },
      },
    ]);
  };

  const filterCounts: Record<FilterKey, number> = useMemo(
    () => ({
      all: totalCount,
      unread: unreadCount,
      transactions: categoryCounts.transactions,
      security: categoryCounts.security,
      offers: categoryCounts.offers,
      updates: categoryCounts.updates,
    }),
    [categoryCounts, totalCount, unreadCount],
  );

  const renderMetaPill = (
    value: string,
    variant: 'category' | 'status' | 'amount' | 'reference',
    tone?: NotificationCategory,
  ) => {
    const toneCategory = tone ?? 'updates';
    return (
      <View
        key={`${variant}-${value}`}
        style={[
          styles.metaPill,
          variant === 'category' && styles.metaPillCategory,
          variant === 'status' && styles.metaPillStatus,
          variant === 'amount' && styles.metaPillAmount,
          toneCategory === 'transactions' && styles.metaPillTransactions,
          toneCategory === 'security' && styles.metaPillSecurity,
          toneCategory === 'offers' && styles.metaPillOffers,
        ]}
      >
        <Text
          style={[
            styles.metaPillText,
            variant === 'category' && styles.metaPillTextStrong,
            toneCategory === 'transactions' && styles.metaPillTextTransactions,
            toneCategory === 'security' && styles.metaPillTextSecurity,
            toneCategory === 'offers' && styles.metaPillTextOffers,
          ]}
        >
          {value}
        </Text>
      </View>
    );
  };

  const renderNotification = (item: NotificationItem, isUnread: boolean) => {
    const category = getCategory(item);
    const amountChip = formatAmountChip(item);
    const referenceChip = formatReferenceChip(item);
    const statusChip = formatStatusChip(item);
    const timeText = item.created_at_diff ?? item.created_at ?? '';

    return (
      <Pressable
        key={item.id}
        style={[styles.notificationRow, isUnread && styles.notificationRowUnread]}
        onPress={() => void handleMarkRead(item)}
      >
        {isUnread ? <View style={styles.notificationAccent} /> : null}
        <View style={[styles.notificationIcon, styles[`notificationIcon${capitalize(category)}` as keyof typeof styles]]}>
          <AppIcon
            ionicon={getCategoryIcon(category) as any}
            size={18}
            color={
              category === 'transactions'
                ? colors.primary
                : category === 'security'
                  ? colors.info
                  : category === 'offers'
                    ? colors.warning
                    : colors.muted
            }
          />
        </View>
        <View style={styles.notificationText}>
          <View style={styles.notificationHeader}>
            <Text style={styles.notificationTitle} numberOfLines={1}>
              {item.title ?? getCategoryLabel(category)}
            </Text>
            <View style={styles.notificationHeaderRight}>
              {isUnread ? <Text style={styles.newBadge}>New</Text> : null}
              {timeText ? (
                <Text style={styles.notificationTime} numberOfLines={1}>
                  {timeText}
                </Text>
              ) : null}
            </View>
          </View>
          <Text style={styles.notificationMessage} numberOfLines={2}>
            {item.message ?? item.details ?? 'New alert'}
          </Text>
          <View style={styles.notificationMeta}>
            {renderMetaPill(getCategoryLabel(category), 'category', category)}
            {statusChip ? renderMetaPill(statusChip, 'status', category) : null}
            {amountChip ? renderMetaPill(amountChip, 'amount', category) : null}
            {referenceChip ? renderMetaPill(referenceChip, 'reference', category) : null}
          </View>
        </View>
      </Pressable>
    );
  };

  const emptyState = getEmptyState(filter);

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Notifications"
        subtitle={`${unreadCount} unread`}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <Pressable style={styles.settingsButton} onPress={() => navigation.navigate('NotificationSettingsScreen')}>
            <AppIcon ionicon="settings-outline" size={18} color={colors.text} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={refetch} tintColor={colors.primary} />
        }
      >
        <Card style={styles.summaryCard}>
          <View style={styles.summaryHeader}>
            <View style={styles.summaryIcon}>
              <AppIcon ionicon="notifications" size={20} color={colors.primary} />
            </View>
            <View style={styles.summaryText}>
              <Text style={styles.summaryTitle}>Inbox</Text>
              <Text style={styles.summarySubtitle}>
                Payments, security, account updates, and offers in one live feed.
              </Text>
            </View>
            <Pressable
              style={[styles.markAllButton, unreadCount === 0 && styles.markAllButtonDisabled]}
              onPress={() => void handleMarkAll()}
              disabled={unreadCount === 0 || markAllMutation.isPending}
            >
              <Text style={[styles.markAllText, unreadCount === 0 && styles.markAllTextDisabled]}>
                {unreadCount > 0 ? 'Mark all' : 'All read'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.summaryStats}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Total</Text>
              <Text style={styles.statValue}>{totalCount}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Unread</Text>
              <Text style={styles.statValue}>{unreadCount}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Security</Text>
              <Text style={styles.statValue}>{categoryCounts.security}</Text>
            </View>
          </View>

          <View style={styles.summaryActions}>
            <Pressable style={styles.actionPill} onPress={() => refetch()}>
              <AppIcon ionicon="refresh" size={14} color={colors.primary} />
              <Text style={styles.actionText}>Refresh</Text>
            </Pressable>
            <Pressable
              style={styles.actionPill}
              onPress={() => navigation.navigate('NotificationSettingsScreen')}
            >
              <AppIcon ionicon="settings-outline" size={14} color={colors.primary} />
              <Text style={styles.actionText}>Preferences</Text>
            </Pressable>
          </View>
        </Card>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((item) => {
            const selected = filter === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.filterPill, selected && styles.filterPillSelected]}
                onPress={() => setFilter(item.key)}
              >
                <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>{item.label}</Text>
                <View style={[styles.filterCount, selected && styles.filterCountSelected]}>
                  <Text style={[styles.filterCountText, selected && styles.filterCountTextSelected]}>
                    {filterCounts[item.key]}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {isLoading ? (
          <Card>
            <Text style={styles.loadingText}>Loading notifications...</Text>
          </Card>
        ) : filteredNotifications.length === 0 ? (
          <EmptyState title={emptyState.title} subtitle={emptyState.subtitle} />
        ) : (
          <>
            {grouped.unread.length > 0 ? (
              <Card style={styles.listCard}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{filter === 'unread' ? 'Unread alerts' : 'Needs attention'}</Text>
                  <View style={styles.sectionCount}>
                    <Text style={styles.sectionCountText}>{grouped.unread.length}</Text>
                  </View>
                </View>
                {grouped.unread.map((item) => renderNotification(item, true))}
              </Card>
            ) : null}

            {grouped.read.length > 0 ? (
              <Card style={styles.listCard}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{filter === 'all' ? 'Activity log' : 'Earlier results'}</Text>
                  <Text style={styles.sectionSubtitle}>Already reviewed</Text>
                </View>
                {grouped.read.map((item) => renderNotification(item, false))}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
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
    settingsButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    summaryCard: {
      marginBottom: spacing.m,
    },
    summaryHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    summaryIcon: {
      width: 42,
      height: 42,
      borderRadius: 15,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summaryText: {
      flex: 1,
    },
    summaryTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.text,
    },
    summarySubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    markAllButton: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    markAllButtonDisabled: {
      opacity: 0.55,
    },
    markAllText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    markAllTextDisabled: {
      color: colors.muted,
    },
    summaryStats: {
      flexDirection: 'row',
      gap: spacing.s,
      marginTop: spacing.m,
    },
    statCard: {
      flex: 1,
      borderRadius: radius.l,
      paddingVertical: spacing.s,
      paddingHorizontal: spacing.s,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    statLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    statValue: {
      marginTop: 6,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    summaryActions: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    actionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.max,
      paddingHorizontal: spacing.m,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    actionText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    filterRow: {
      paddingBottom: spacing.s,
      marginBottom: spacing.m,
    },
    filterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.m,
      paddingVertical: 10,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      marginRight: spacing.s,
    },
    filterPillSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    filterLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    filterLabelSelected: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    filterCount: {
      minWidth: 24,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterCountSelected: {
      backgroundColor: colors.white,
    },
    filterCountText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.text,
    },
    filterCountTextSelected: {
      color: colors.primary,
    },
    listCard: {
      paddingTop: spacing.m,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    sectionSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    sectionCount: {
      paddingHorizontal: spacing.s,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    sectionCountText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    notificationRow: {
      position: 'relative',
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s + 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    notificationRowUnread: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      marginBottom: spacing.xs,
      borderBottomWidth: 0,
    },
    notificationAccent: {
      position: 'absolute',
      left: 0,
      top: 10,
      bottom: 10,
      width: 3,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    notificationIcon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      marginTop: 2,
    },
    notificationIconTransactions: {
      backgroundColor: colors.primarySoft,
    },
    notificationIconSecurity: {
      backgroundColor: `${colors.info}20`,
    },
    notificationIconOffers: {
      backgroundColor: `${colors.warning}20`,
    },
    notificationIconUpdates: {
      backgroundColor: colors.surface,
    },
    notificationText: {
      flex: 1,
    },
    notificationHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    notificationHeaderRight: {
      alignItems: 'flex-end',
      gap: spacing.xs,
      flexShrink: 0,
    },
    notificationTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 20,
      color: colors.text,
    },
    newBadge: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max,
      overflow: 'hidden',
    },
    notificationMessage: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    notificationTime: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    notificationMeta: {
      marginTop: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    metaPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    metaPillCategory: {
      backgroundColor: colors.surfaceAlt,
    },
    metaPillStatus: {
      backgroundColor: colors.surface,
    },
    metaPillAmount: {
      backgroundColor: colors.surface,
    },
    metaPillTransactions: {
      borderColor: colors.primarySoft,
      backgroundColor: colors.primarySoft,
    },
    metaPillSecurity: {
      borderColor: `${colors.info}24`,
      backgroundColor: `${colors.info}16`,
    },
    metaPillOffers: {
      borderColor: `${colors.warning}25`,
      backgroundColor: `${colors.warning}14`,
    },
    metaPillText: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    metaPillTextStrong: {
      fontFamily: fonts.bold,
    },
    metaPillTextTransactions: {
      color: colors.primary,
    },
    metaPillTextSecurity: {
      color: colors.info,
    },
    metaPillTextOffers: {
      color: colors.warning,
    },
    loadingText: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
