import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../components/ui/AppIcon';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, EmptyState, TopBar, fonts, spacing } from '../../../components/ui';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';

type RequestHistoryItem = {
  id: string;
  reference: string;
  amount: number;
  currency: string;
  status: string;
  statusText: string;
  details: string;
  createdAt: string;
  createdAtRaw?: string;
  expiresAt?: string;
  note?: string;
  pending: boolean;
  counterpartyName?: string;
  counterpartyIdentifier?: string;
  request: Record<string, any>;
};

const formatDateText = (value?: string) => {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) return text;
  return new Date(timestamp).toLocaleString();
};

const statusTone = (status: string, colors: typeof import('../../../components/ui/theme').lightColors) => {
  const normalized = status.toLowerCase();
  if (normalized.includes('pending') || normalized.includes('process')) {
    return {
      bg: 'rgba(251,191,36,0.18)',
      fg: colors.warning,
      icon: 'time-outline',
    } as const;
  }
  if (normalized.includes('approved') || normalized.includes('success') || normalized.includes('complete')) {
    return {
      bg: 'rgba(34,197,94,0.18)',
      fg: colors.success,
      icon: 'checkmark-circle-outline',
    } as const;
  }
  return {
    bg: 'rgba(248,113,113,0.18)',
    fg: colors.danger,
    icon: 'close-circle-outline',
  } as const;
};

export function RequestMoneyHistoryScreen() {
  const navigation = useNavigation<any>();
  const { colors, gradients, isDark, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const activeCurrency = getActiveCurrency();
  const [tab, setTab] = useState<'sent' | 'received'>('sent');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sentQuery = useQuery({
    queryKey: ['request-money-history'],
    queryFn: () => userService.getRequestMoneyHistory(),
  });

  const receivedQuery = useQuery({
    queryKey: ['request-money-received-history'],
    queryFn: () => userService.getReceivedRequestHistory(),
  });

  const mapRows = (rows: any[]): RequestHistoryItem[] =>
    rows.map((row, index) => {
      const requestId = String(row.id ?? `request-${index}`);
      const reference = String(row.reference ?? row.trx ?? `REQ-${index}`);
      const createdAtValue = row.created_at ?? row.created_at_diff ?? new Date().toISOString();
      const createdAt =
        typeof createdAtValue === 'string' && !Number.isNaN(Date.parse(createdAtValue))
          ? new Date(createdAtValue).toLocaleString()
          : String(createdAtValue);
      const status = String(row.status ?? 'PENDING').toUpperCase();
      const statusText = String(row.status_text ?? status);
      const counterparty = row.counterparty && typeof row.counterparty === 'object' ? row.counterparty : {};
      return {
        id: requestId,
        reference,
        amount: Number(row.final_amount ?? row.total_amount ?? row.amount ?? 0),
        currency: String(row.currency ?? activeCurrency).toUpperCase(),
        status,
        statusText,
        details: String(row.details ?? 'Money request'),
        createdAt,
        createdAtRaw: typeof row.created_at === 'string' ? row.created_at : undefined,
        expiresAt: typeof row.expires_at === 'string' ? row.expires_at : undefined,
        note: row.note ? String(row.note) : undefined,
        pending: Boolean(row.is_actionable ?? status === 'PENDING'),
        counterpartyName: String(counterparty.display_name ?? '').trim() || undefined,
        counterpartyIdentifier: String(counterparty.identifier ?? '').trim() || undefined,
        request: row && typeof row === 'object' ? row : {},
      };
    });

  const sentItems = useMemo(() => {
    const rows = Array.isArray(sentQuery.data?.request_moneys) ? sentQuery.data.request_moneys : [];
    return mapRows(rows);
  }, [activeCurrency, sentQuery.data]);

  const receivedItems = useMemo(() => {
    const rows = Array.isArray(receivedQuery.data?.requested_moneys)
      ? receivedQuery.data.requested_moneys
      : [];
    return mapRows(rows);
  }, [activeCurrency, receivedQuery.data]);

  const pendingReceivedCount = useMemo(
    () => receivedItems.filter((item) => item.pending).length,
    [receivedItems],
  );

  const activeItems = tab === 'sent' ? sentItems : receivedItems;
  const isLoading = tab === 'sent' ? sentQuery.isLoading : receivedQuery.isLoading;

  const sentTotal = useMemo(
    () => sentItems.reduce((sum, item) => sum + item.amount, 0),
    [sentItems],
  );
  const receivedTotal = useMemo(
    () => receivedItems.reduce((sum, item) => sum + item.amount, 0),
    [receivedItems],
  );

  const handleCopy = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedId(value);
      setTimeout(() => setCopiedId(null), 1200);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="Requests" subtitle="Sent and received activity" onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>REQUEST CENTER</Text>
          <Text style={styles.heroTitle}>Track every collection request from one place.</Text>
          <Text style={styles.heroSubtitle}>Pending approvals, sent requests, and completed collections stay grouped by status.</Text>

          <View style={styles.statRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{sentItems.length}</Text>
              <Text style={styles.statLabel}>Sent</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{receivedItems.length}</Text>
              <Text style={styles.statLabel}>Received</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{pendingReceivedCount}</Text>
              <Text style={styles.statLabel}>Pending</Text>
            </View>
          </View>
        </LinearGradient>

        <Card>
          <Text style={styles.sectionTitle}>View</Text>
          <View style={styles.segmentWrap}>
            <Pressable
              onPress={() => setTab('sent')}
              style={[styles.segmentButton, tab === 'sent' && styles.segmentButtonActive]}
            >
              <Text style={[styles.segmentLabel, tab === 'sent' && styles.segmentLabelActive]}>Sent</Text>
              <Text style={[styles.segmentMeta, tab === 'sent' && styles.segmentMetaActive]}>{sentItems.length} requests</Text>
            </Pressable>
            <Pressable
              onPress={() => setTab('received')}
              style={[styles.segmentButton, tab === 'received' && styles.segmentButtonActive]}
            >
              <Text style={[styles.segmentLabel, tab === 'received' && styles.segmentLabelActive]}>Received</Text>
              <Text style={[styles.segmentMeta, tab === 'received' && styles.segmentMetaActive]}>{receivedItems.length} requests</Text>
            </Pressable>
          </View>

          <View style={styles.summaryStrip}>
            <View style={styles.summaryStripBlock}>
              <Text style={styles.summaryStripLabel}>{tab === 'sent' ? 'Requested total' : 'Requested from you'}</Text>
              <Text style={styles.summaryStripValue}>
                {formatCurrencyAmount(tab === 'sent' ? sentTotal : receivedTotal, activeCurrency as any)}
              </Text>
            </View>
            {tab === 'received' ? (
              <View style={styles.summaryStripBlock}>
                <Text style={styles.summaryStripLabel}>Awaiting review</Text>
                <Text style={styles.summaryStripValue}>{pendingReceivedCount}</Text>
              </View>
            ) : null}
          </View>
        </Card>

        <Card title={tab === 'sent' ? 'Sent Requests' : 'Received Requests'} subtitle={tab === 'sent' ? 'Requests waiting for payer action or already settled.' : 'Approve quickly after checking identity and amount.'}>
          {isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>Loading requests...</Text>
            </View>
          ) : null}

          {!isLoading && !activeItems.length ? (
            <EmptyState
              title={tab === 'sent' ? 'No sent requests yet' : 'No received requests yet'}
              subtitle="Requests will appear here once created."
            />
          ) : null}

          {activeItems.map((item) => {
            const tone = statusTone(item.status, colors);
            const primaryName = item.counterpartyName ?? item.details;
            const secondaryText = item.counterpartyIdentifier ?? (item.note ? item.note : 'NyZen user');
            return (
              <Pressable
                key={item.id}
                style={({ pressed }) => [styles.itemCard, pressed && styles.itemCardPressed]}
                onPress={() => {
                  if (tab === 'received' && item.pending) {
                    navigation.navigate('RequestMoneyApproveScreen', { request: item.request });
                  }
                }}
              >
                <View style={styles.itemTopRow}>
                  <View style={styles.itemIdentityWrap}>
                    <View style={styles.itemAvatar}>
                      <Text style={styles.itemAvatarText}>
                        {primaryName
                          .split(' ')
                          .map((part) => part[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.itemIdentityBody}>
                      <Text style={styles.itemName}>{primaryName}</Text>
                      <Text style={styles.itemIdentifier}>{secondaryText}</Text>
                    </View>
                  </View>
                  <Text style={styles.itemAmount}>{formatCurrencyAmount(item.amount, item.currency as any)}</Text>
                </View>

                <View style={styles.statusRow}>
                  <View style={[styles.statusBadge, { backgroundColor: tone.bg }]}>
                    <AppIcon ionicon={tone.icon} size={12} color={tone.fg} />
                    <Text style={[styles.statusText, { color: tone.fg }]}>{item.statusText}</Text>
                  </View>
                  <Text style={styles.timeText}>{item.createdAt}</Text>
                </View>

                <View style={styles.metaGrid}>
                  <View style={styles.metaPill}>
                    <AppIcon ionicon="receipt-outline" size={12} color={colors.primary} />
                    <Text style={styles.metaPillText}>{item.reference}</Text>
                  </View>
                  {item.expiresAt && item.pending ? (
                    <View style={styles.metaPill}>
                      <AppIcon ionicon="alarm-outline" size={12} color={colors.primary} />
                      <Text style={styles.metaPillText}>{formatDateText(item.expiresAt)}</Text>
                    </View>
                  ) : null}
                </View>

                {item.note ? <Text style={styles.noteText}>{item.note}</Text> : null}

                <View style={styles.footerRow}>
                  <Pressable style={styles.copyBtn} onPress={() => handleCopy(item.reference)}>
                    <AppIcon
                      ionicon={copiedId === item.reference ? 'checkmark' : 'copy-outline'}
                      size={14}
                      color={copiedId === item.reference ? colors.success : colors.primary}
                    />
                    <Text style={styles.copyText}>{copiedId === item.reference ? 'Copied' : 'Copy Ref'}</Text>
                  </Pressable>

                  {tab === 'received' && item.pending ? (
                    <View style={styles.reviewCta}>
                      <Text style={styles.reviewCtaText}>Review now</Text>
                      <AppIcon ionicon="chevron-forward" size={14} color={colors.primary} />
                    </View>
                  ) : (
                    <Text style={styles.footerHint}>{item.pending ? 'Waiting for action' : 'Completed activity'}</Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </Card>

        {tab === 'sent' ? <Button label="New Request" onPress={() => navigation.navigate('RequestMoneyScreen')} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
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
      borderRadius: 26,
      padding: spacing.l,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroEyebrow: {
      fontFamily: fonts.bold,
      fontSize: 11,
      letterSpacing: 1.2,
      color: 'rgba(255,255,255,0.74)',
    },
    heroTitle: {
      marginTop: spacing.s,
      fontFamily: fonts.bold,
      fontSize: 22,
      lineHeight: 28,
      color: colors.white,
    },
    heroSubtitle: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: 'rgba(255,255,255,0.9)',
    },
    statRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    statCard: {
      flex: 1,
      borderRadius: 18,
      paddingVertical: spacing.m,
      paddingHorizontal: spacing.s,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
    },
    statValue: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.white,
    },
    statLabel: {
      marginTop: 4,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: 'rgba(255,255,255,0.86)',
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    segmentWrap: {
      flexDirection: 'row',
      gap: spacing.s,
    },
    segmentButton: {
      flex: 1,
      borderRadius: 18,
      paddingVertical: spacing.m,
      paddingHorizontal: spacing.m,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
    },
    segmentButtonActive: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.surface : colors.primarySoft,
    },
    segmentLabel: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    segmentLabelActive: {
      color: colors.primary,
    },
    segmentMeta: {
      marginTop: 4,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    segmentMetaActive: {
      color: colors.primary,
    },
    summaryStrip: {
      marginTop: spacing.m,
      flexDirection: 'row',
      gap: spacing.s,
    },
    summaryStripBlock: {
      flex: 1,
      borderRadius: 16,
      padding: spacing.m,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    summaryStripLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    summaryStripValue: {
      marginTop: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.text,
    },
    loadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    itemCard: {
      borderRadius: 20,
      padding: spacing.m,
      marginBottom: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surface,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      ...shadows.soft,
    },
    itemCardPressed: {
      opacity: 0.96,
    },
    itemTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    itemIdentityWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    itemAvatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surface : colors.card,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    itemAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    itemIdentityBody: {
      flex: 1,
    },
    itemName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    itemIdentifier: {
      marginTop: 3,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    itemAmount: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      textAlign: 'right',
    },
    statusRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 5,
    },
    statusText: {
      fontFamily: fonts.bold,
      fontSize: 10,
    },
    timeText: {
      flex: 1,
      textAlign: 'right',
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    metaGrid: {
      marginTop: spacing.s,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    metaPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: isDark ? colors.surface : colors.card,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    metaPillText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.text,
    },
    noteText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 18,
      color: colors.body,
    },
    footerRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
    },
    copyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 999,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      backgroundColor: isDark ? colors.surface : colors.white,
    },
    copyText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.primary,
    },
    reviewCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    reviewCtaText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    footerHint: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
  });
