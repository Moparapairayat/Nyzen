import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  Button,
  Card,
  ReceiptActions,
  SuccessDetailsCard,
  TopBar,
  buildSuccessDetails,
  fonts,
  spacing,
} from '../../../components/ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';

const AnimatedView = Animated.View as any;
const TERMINAL_LIFECYCLE_STATES = new Set(['completed', 'failed', 'settled']);

type LifecycleStep = {
  key: string;
  label: string;
  state: 'done' | 'active' | 'todo' | 'failed';
  timestamp?: string | null;
};

type LifecyclePayload = {
  current?: string;
  status?: string;
  steps?: LifecycleStep[];
};

function normalizeLifecycleSteps(raw: unknown): LifecycleStep[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((row) => row && typeof row === 'object')
    .map((row: any) => {
      const key = String(row.key ?? '').trim();
      const label = String(row.label ?? key ?? '').trim();
      const normalizedState = String(row.state ?? '').trim().toLowerCase();
      const state: LifecycleStep['state'] =
        normalizedState === 'done' || normalizedState === 'active' || normalizedState === 'failed'
          ? normalizedState
          : 'todo';
      const timestamp = String(row.timestamp ?? '').trim();

      return {
        key: key || label || 'step',
        label: label || 'Step',
        state,
        timestamp: timestamp || null,
      };
    });
}

function formatLifecycleTimestamp(value?: string | null): string {
  if (!value) return 'Waiting for update';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function humanizeLifecycleStatus(current: string, fallback: string): string {
  const normalized = current.trim().toLowerCase();
  if (normalized === 'processing') return 'In Progress';
  if (normalized === 'completed') return 'Completed';
  if (normalized === 'failed') return 'Failed';
  if (normalized === 'settled') return 'Settled';
  if (normalized === 'initiated') return 'Initiated';
  return fallback.trim() || 'Completed';
}

function toInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) return 'U';
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
}

export function SendMoneySuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateSession } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const params = route.params ?? {};
  const transactionReference = String(
    (params as any).reference ?? (params as any).trx ?? (params as any).transaction_id ?? '',
  ).trim();
  const recipientIdentifier = String((params as any).recipientIdentifier ?? '').trim();
  const amount: string = params.amount ?? '0';
  const activeCurrency = getActiveCurrency();
  const formattedAmount = formatCurrencyAmount(amount, activeCurrency);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [statusPayload, setStatusPayload] = useState<Record<string, any> | null>(null);
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [retryingStatus, setRetryingStatus] = useState(false);
  const pulse = useRef(new Animated.Value(1)).current;
  const lifecycleCurrentRef = useRef<string>('');

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const lifecyclePayload = useMemo((): LifecyclePayload | null => {
    const payloadLifecycle =
      statusPayload && typeof statusPayload.status_lifecycle === 'object'
        ? statusPayload.status_lifecycle
        : null;
    const transactionLifecycle =
      statusPayload?.transaction && typeof statusPayload.transaction.status_lifecycle === 'object'
        ? statusPayload.transaction.status_lifecycle
        : null;
    const routeLifecycle =
      params && typeof (params as any).status_lifecycle === 'object'
        ? (params as any).status_lifecycle
        : null;

    return (payloadLifecycle ?? transactionLifecycle ?? routeLifecycle) as LifecyclePayload | null;
  }, [params, statusPayload]);

  const lifecycleSteps = useMemo(
    () => normalizeLifecycleSteps(lifecyclePayload?.steps),
    [lifecyclePayload?.steps],
  );

  const liveStatus = String(
    statusPayload?.transaction?.status ?? lifecyclePayload?.status ?? params.status ?? 'SUCCESS',
  )
    .trim()
    .toUpperCase();
  const liveCurrent = String(lifecyclePayload?.current ?? '').trim().toLowerCase();
  const resolvedStatusText = humanizeLifecycleStatus(liveCurrent, liveStatus);
  const isInstantCompleted =
    liveCurrent === 'completed' ||
    liveCurrent === 'settled' ||
    (liveCurrent === '' && (liveStatus === 'SUCCESS' || liveStatus === 'COMPLETED'));

  const statusTone = useMemo(() => {
    const normalized = `${liveCurrent} ${liveStatus}`.toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject') || normalized.includes('error')) {
      return {
        icon: 'close-circle-outline' as const,
        color: colors.danger,
        bg: isDark ? 'rgba(240,123,123,0.16)' : 'rgba(228,88,88,0.12)',
        border: isDark ? 'rgba(240,123,123,0.34)' : 'rgba(228,88,88,0.28)',
      };
    }
    if (normalized.includes('pending') || normalized.includes('process') || normalized.includes('initiated')) {
      return {
        icon: 'time-outline' as const,
        color: colors.warning,
        bg: isDark ? 'rgba(225,179,90,0.16)' : 'rgba(200,142,47,0.12)',
        border: isDark ? 'rgba(225,179,90,0.34)' : 'rgba(200,142,47,0.28)',
      };
    }
    return {
      icon: 'checkmark-circle-outline' as const,
      color: colors.success,
      bg: isDark ? 'rgba(53,200,138,0.16)' : 'rgba(43,182,115,0.12)',
      border: isDark ? 'rgba(53,200,138,0.34)' : 'rgba(43,182,115,0.28)',
    };
  }, [colors.danger, colors.success, colors.warning, isDark, liveCurrent, liveStatus]);

  const details = useMemo(() => {
    const transaction = statusPayload?.transaction ?? {};
    const balanceCurrency = String(
      transaction.balance_currency ?? (params as any).balance_currency ?? activeCurrency,
    )
      .trim()
      .toUpperCase();
    const preBalance = Number(transaction.pre_balance ?? (params as any).pre_balance);
    const postBalance = Number(transaction.post_balance ?? (params as any).post_balance);
    const providerReference = String(
      transaction.provider_reference ?? (params as any).provider_reference ?? '',
    ).trim();
    const extraRows: Array<{ label: string; value: string }> = [];

    if (Number.isFinite(preBalance)) {
      extraRows.push({
        label: 'Balance Before',
        value: formatCurrencyAmount(preBalance, balanceCurrency as any),
      });
    }
    if (Number.isFinite(postBalance)) {
      extraRows.push({
        label: 'Balance After',
        value: formatCurrencyAmount(postBalance, balanceCurrency as any),
      });
    }
    if (providerReference) {
      extraRows.push({
        label: 'Provider Ref',
        value: providerReference,
      });
    }
    if (resolvedStatusText) {
      extraRows.push({
        label: 'Send Status',
        value: resolvedStatusText,
      });
    }

    return buildSuccessDetails(
      {
        ...params,
        status: transaction.status ?? params.status ?? 'SUCCESS',
        created_at: transaction.updated_at ?? transaction.created_at ?? params.created_at,
        reference: transaction.reference ?? params.reference ?? transactionReference,
        trx: transaction.reference ?? params.trx ?? transactionReference,
      },
      activeCurrency,
      extraRows,
    );
  }, [activeCurrency, params, resolvedStatusText, statusPayload?.transaction, transactionReference]);

  const recipientName = useMemo(() => {
    const routeName = String((params as any).recipient ?? '').trim();
    if (routeName) return routeName;
    const counterparty = statusPayload?.transaction?.counterparty;
    if (!counterparty || typeof counterparty !== 'object') return 'Recipient';

    const fallback = String(
      counterparty.name ?? counterparty.username ?? counterparty.mobile ?? 'Recipient',
    ).trim();
    return fallback || 'Recipient';
  }, [params, statusPayload?.transaction?.counterparty]);

  const recipientSubtitle = useMemo(() => {
    const routeIdentifier = String(recipientIdentifier).trim();
    if (routeIdentifier) return routeIdentifier;
    const counterparty = statusPayload?.transaction?.counterparty;
    if (!counterparty || typeof counterparty !== 'object') return 'NyZen user';
    const fallback = String(counterparty.mobile ?? counterparty.username ?? 'NyZen user').trim();
    return fallback || 'NyZen user';
  }, [recipientIdentifier, statusPayload?.transaction?.counterparty]);

  const syncTransactionStatus = useCallback(
    async (showBusyIndicator = false): Promise<boolean> => {
      if (!transactionReference) return false;
      try {
        if (showBusyIndicator) {
          setStatusRefreshing(true);
        }
        const payload = await userService.getWalletTransactionStatus(transactionReference);
        setStatusPayload(payload && typeof payload === 'object' ? payload : null);
        setStatusError(null);
        lifecycleCurrentRef.current = String(payload?.status_lifecycle?.current ?? '').trim().toLowerCase();
        return true;
      } catch (error) {
        setStatusError(extractApiErrorMessage(error, 'Status sync unavailable.'));
        return false;
      } finally {
        if (showBusyIndicator) {
          setStatusRefreshing(false);
        }
      }
    },
    [transactionReference],
  );

  useEffect(() => {
    lifecycleCurrentRef.current = liveCurrent;
  }, [liveCurrent]);

  useEffect(() => {
    if (!transactionReference) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const maxAttempts = 8;

    const shouldContinuePolling = () => {
      const current = lifecycleCurrentRef.current;
      if (!current) return true;
      return !TERMINAL_LIFECYCLE_STATES.has(current);
    };

    const poll = async () => {
      if (stopped) return;
      attempts += 1;
      await syncTransactionStatus(attempts === 1);
      if (stopped) return;
      if (!stopped && attempts < maxAttempts && shouldContinuePolling()) {
        timer = setTimeout(() => {
          void poll();
        }, 3500);
      }
    };

    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [syncTransactionStatus, transactionReference]);

  const handleRetryStatusSync = async () => {
    if (retryingStatus || statusRefreshing) return;
    try {
      setRetryingStatus(true);
      await syncTransactionStatus(true);
    } finally {
      setRetryingStatus(false);
    }
  };

  const handleSaveFavorite = async () => {
    if (!recipientIdentifier) {
      Alert.alert('Unavailable', 'Recipient identifier is not available for this transaction.');
      return;
    }
    try {
      setSavingFavorite(true);
      await userService.setWalletRecipientFavorite({
        recipient: recipientIdentifier,
        favorite: true,
      });
      Alert.alert('Saved', 'Recipient saved to favorites.');
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not save favorite right now.'));
    } finally {
      setSavingFavorite(false);
    }
  };

  const handleGoDashboard = async () => {
    if (dashboardLoading) return;

    try {
      setDashboardLoading(true);
      const summary = await userService.getWalletSummary();
      const wallet = summary?.wallet && typeof summary.wallet === 'object' ? summary.wallet : {};
      const nextBalance = Number(
        wallet.available_balance ?? wallet.current_balance ?? wallet.balance ?? NaN,
      );

      if (session?.user && Number.isFinite(nextBalance)) {
        await updateSession({
          user: {
            ...session.user,
            balance: nextBalance,
            wallet_balance: nextBalance,
            available_balance: nextBalance,
            current_balance: nextBalance,
          } as any,
        });
      }
    } catch {
      // Navigate even if refresh fails so success flow is not blocked.
    } finally {
      setDashboardLoading(false);
      navigation.navigate('DashboardScreen');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Send Money"
        subtitle="Success"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AnimatedView style={[styles.iconWrap, { transform: [{ scale: pulse }] }]}>
          <Ionicons name="checkmark-circle" size={64} color={colors.success} />
        </AnimatedView>
        <Text style={styles.title}>Send Money Successful</Text>
        <Text style={styles.subtitle}>{formattedAmount} has been sent successfully.</Text>

        <Card style={styles.recipientCard}>
          <View style={styles.recipientRow}>
            <View style={styles.recipientAvatar}>
              <Text style={styles.recipientAvatarText}>{toInitials(recipientName)}</Text>
            </View>
            <View style={styles.recipientMeta}>
              <Text style={styles.recipientName} numberOfLines={1}>
                {recipientName}
              </Text>
              <Text style={styles.recipientSubtext} numberOfLines={1}>
                {recipientSubtitle}
              </Text>
            </View>
          </View>
        </Card>

        <View
          style={[
            styles.statusRow,
            {
              backgroundColor: statusTone.bg,
              borderColor: statusTone.border,
            },
          ]}
        >
          <Ionicons name={statusTone.icon} size={14} color={statusTone.color} />
          <Text style={[styles.statusText, { color: statusTone.color }]}>
            {statusRefreshing
              ? 'Syncing send money status...'
              : isInstantCompleted
                ? 'Instant delivery completed'
                : `Status: ${resolvedStatusText}`}
          </Text>
        </View>

        {statusError ? (
          <View style={styles.statusErrorWrap}>
            <Text style={styles.statusErrorText}>{statusError}</Text>
            <Button
              label={retryingStatus ? 'Retrying...' : 'Retry Sync'}
              variant="secondary"
              size="sm"
              fullWidth={false}
              disabled={retryingStatus || statusRefreshing}
              onPress={() => void handleRetryStatusSync()}
            />
          </View>
        ) : null}

        {lifecycleSteps.length > 0 && !isInstantCompleted ? (
          <Card style={styles.timelineCard}>
            <Text style={styles.timelineTitle}>Send Money Timeline</Text>
            {lifecycleSteps.map((step, index) => {
              const isDone = step.state === 'done';
              const isActive = step.state === 'active';
              const isFailed = step.state === 'failed';

              return (
                <View key={`${step.key}-${index}`} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        isDone && { backgroundColor: colors.success, borderColor: colors.success },
                        isActive && { backgroundColor: colors.info, borderColor: colors.info },
                        isFailed && { backgroundColor: colors.danger, borderColor: colors.danger },
                      ]}
                    />
                    {index < lifecycleSteps.length - 1 ? (
                      <View
                        style={[
                          styles.timelineLine,
                          (isDone || isActive) && { backgroundColor: colors.primary },
                        ]}
                      />
                    ) : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text style={styles.timelineLabel}>{step.label}</Text>
                    <Text style={styles.timelineTime}>{formatLifecycleTimestamp(step.timestamp)}</Text>
                  </View>
                </View>
              );
            })}
          </Card>
        ) : null}

        <View style={styles.noticeRow}>
          <Ionicons name="notifications-outline" size={14} color={colors.info} />
          <Text style={styles.noticeText}>
            Recipient will receive this money instantly.
          </Text>
        </View>
        <View style={styles.quickActionRow}>
          <Button
            label="Send Again"
            variant="secondary"
            size="sm"
            fullWidth={false}
            style={styles.quickActionButton}
            labelStyle={styles.quickActionLabel}
            onPress={() => navigation.navigate('SendMoneyScreen')}
          />
          <Button
            label={savingFavorite ? 'Saving...' : 'Save Favorite'}
            variant="secondary"
            size="sm"
            fullWidth={false}
            disabled={savingFavorite}
            style={styles.quickActionButton}
            labelStyle={styles.quickActionLabel}
            onPress={() => void handleSaveFavorite()}
          />
        </View>
        <SuccessDetailsCard details={details} />
        <ReceiptActions details={details} transactionReference={transactionReference} />
        <View style={styles.actionRow}>
          <Button
            label={dashboardLoading ? 'Refreshing...' : 'Go to Dashboard'}
            onPress={() => void handleGoDashboard()}
            disabled={dashboardLoading}
          />
          <Button
            label="Transaction History"
            variant="secondary"
            onPress={() => navigation.navigate('SendMoneyHistoryScreen')}
          />
        </View>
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
    content: {
      flexGrow: 1,
      padding: spacing.l,
      alignItems: 'center',
      justifyContent: 'flex-start',
    },
    iconWrap: {
      width: 96,
      height: 96,
      borderRadius: 48,
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : 'rgba(22,163,74,0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.text,
      marginBottom: spacing.s,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      textAlign: 'center',
      marginBottom: spacing.s,
    },
    recipientCard: {
      width: '100%',
      marginBottom: spacing.s,
      paddingVertical: spacing.s,
    },
    recipientRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    recipientAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    recipientAvatarText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
    recipientMeta: {
      flex: 1,
    },
    recipientName: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.text,
    },
    recipientSubtext: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
      marginTop: 1,
    },
    statusRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
    },
    statusText: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 12,
    },
    statusErrorText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.danger,
    },
    statusErrorWrap: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    timelineCard: {
      width: '100%',
      marginBottom: spacing.s,
    },
    timelineTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
      marginBottom: spacing.s,
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      minHeight: 46,
    },
    timelineRail: {
      width: 24,
      alignItems: 'center',
    },
    timelineDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      marginTop: 4,
    },
    timelineLine: {
      width: 2,
      flex: 1,
      backgroundColor: colors.borderLight,
      marginTop: 4,
      marginBottom: 4,
    },
    timelineBody: {
      flex: 1,
      paddingBottom: spacing.s,
    },
    timelineLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginBottom: 2,
    },
    timelineTime: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.body,
    },
    noticeRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      borderRadius: 12,
      marginBottom: spacing.l,
    },
    noticeText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.body,
    },
    quickActionRow: {
      width: '100%',
      flexDirection: 'row',
      gap: spacing.s,
      marginBottom: spacing.m,
      alignItems: 'stretch',
    },
    quickActionButton: {
      flex: 1,
      paddingHorizontal: spacing.s,
    },
    quickActionLabel: {
      fontSize: 12,
      lineHeight: 16,
    },
    actionRow: {
      width: '100%',
      gap: spacing.s,
      marginTop: spacing.m,
    },
  });
