import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, BackHandler, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { ReceiptActions, UserAvatar, buildSuccessDetails, fonts, radius, spacing } from '../../../ui';
import { formatCurrencyAmount, getActiveCurrency } from '../../../lib/money/currencyStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { sendMoneyApi } from '../api';
import { walletApi } from '../../../lib/api/wallet';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useAuth } from '../../../app/providers/AuthProvider';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
const TERMINAL_LIFECYCLE_STATES = new Set(['completed', 'failed', 'settled']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Rows the summary card already shows, so "More details" skips them.
const SUMMARY_LABELS = new Set(['Amount', 'Discount', 'Charge', 'Total', 'Transaction ID', 'Account', 'Note', 'Time']);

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

type StatusKind = 'success' | 'pending' | 'failed';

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

function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes}`;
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
  const recipientProfile = (params as any).recipientProfile ?? null;
  const amount: string = params.amount ?? '0';
  const currency = String((params as any).currency ?? getActiveCurrency()).trim().toUpperCase();
  const currencyCode = currency as any;
  const formattedAmount = formatCurrencyAmount(amount, currencyCode);
  const fee = Number((params as any).charge ?? 0);
  const safeFee = Number.isFinite(fee) ? fee : 0;
  const total = (Number(amount) || 0) + safeFee;
  const note = String((params as any).note ?? '').trim();

  const [savingFavorite, setSavingFavorite] = useState(false);
  const [favoriteSaved, setFavoriteSaved] = useState(Boolean(recipientProfile?.is_favorite));
  const [statusPayload, setStatusPayload] = useState<Record<string, any> | null>(null);
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [retryingStatus, setRetryingStatus] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [copied, setCopied] = useState(false);
  const appear = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const lifecycleCurrentRef = useRef<string>('');

  useEffect(() => {
    Animated.spring(appear, { toValue: 1, useNativeDriver: true, friction: 5, tension: 70 }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ripple, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ripple, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(500),
      ]),
      { iterations: 3 },
    );
    loop.start();
    return () => loop.stop();
  }, [appear, ripple]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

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
    (liveCurrent === '' && (liveStatus === 'SUCCESS' || liveStatus === 'COMPLETED' || liveStatus === 'POSTED'));

  const statusKind = useMemo((): StatusKind => {
    const normalized = `${liveCurrent} ${liveStatus}`.toLowerCase();
    if (normalized.includes('fail') || normalized.includes('reject') || normalized.includes('error')) return 'failed';
    if (normalized.includes('pending') || normalized.includes('process') || normalized.includes('initiated')) return 'pending';
    return 'success';
  }, [liveCurrent, liveStatus]);

  const tone = useMemo(() => {
    if (statusKind === 'failed') {
      return { color: colors.danger, soft: isDark ? 'rgba(248,113,113,0.16)' : '#FDECEC', icon: 'close' as AppIconName };
    }
    if (statusKind === 'pending') {
      return { color: colors.warning, soft: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7', icon: 'clock' as AppIconName };
    }
    return { color: colors.success, soft: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8', icon: 'check' as AppIconName };
  }, [colors.danger, colors.success, colors.warning, isDark, statusKind]);

  const details = useMemo(() => {
    const transaction = statusPayload?.transaction ?? {};
    const balanceCurrency = String(transaction.balance_currency ?? (params as any).balance_currency ?? currency)
      .trim()
      .toUpperCase();
    const preBalance = Number(transaction.pre_balance ?? (params as any).pre_balance);
    const postBalance = Number(transaction.post_balance ?? (params as any).post_balance);
    const providerReference = String(transaction.provider_reference ?? (params as any).provider_reference ?? '').trim();
    const extraRows: Array<{ label: string; value: string }> = [];

    if (Number.isFinite(preBalance)) {
      extraRows.push({ label: 'Balance Before', value: formatCurrencyAmount(preBalance, balanceCurrency as any) });
    }
    if (Number.isFinite(postBalance)) {
      extraRows.push({ label: 'Balance After', value: formatCurrencyAmount(postBalance, balanceCurrency as any) });
    }
    if (providerReference) {
      extraRows.push({ label: 'Provider Ref', value: providerReference });
    }
    if (resolvedStatusText) {
      extraRows.push({ label: 'Send Status', value: resolvedStatusText });
    }

    return buildSuccessDetails(
      {
        ...params,
        status: transaction.status ?? params.status ?? 'SUCCESS',
        created_at: transaction.updated_at ?? transaction.created_at ?? params.created_at,
        reference: transaction.reference ?? params.reference ?? transactionReference,
        trx: transaction.reference ?? params.trx ?? transactionReference,
      },
      currency,
      extraRows,
    );
  }, [currency, params, resolvedStatusText, statusPayload?.transaction, transactionReference]);

  const transactionId = details.find((row) => row.label === 'Transaction ID')?.value ?? transactionReference;
  const moreRows = details.filter((row) => !SUMMARY_LABELS.has(row.label));
  const createdAt = formatDateTime(
    statusPayload?.transaction?.created_at ?? (params as any).created_at ?? new Date().toISOString(),
  );

  const recipientName = useMemo(() => {
    const routeName = String((params as any).recipient ?? '').trim();
    if (routeName) return routeName;
    const counterparty = statusPayload?.transaction?.counterparty;
    if (!counterparty || typeof counterparty !== 'object') return 'Recipient';

    const fallback = String(counterparty.name ?? counterparty.username ?? counterparty.mobile ?? 'Recipient').trim();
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

  const recipientFirstName = recipientName.trim().split(/\s+/)[0] || recipientName;

  const syncTransactionStatus = useCallback(
    async (showBusyIndicator = false): Promise<boolean> => {
      if (!transactionReference) return false;
      try {
        if (showBusyIndicator) {
          setStatusRefreshing(true);
        }
        const payload = await walletApi.getWalletTransactionStatus(transactionReference);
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
    if (favoriteSaved || savingFavorite) return;
    if (!recipientIdentifier) {
      Alert.alert('Unavailable', 'Recipient identifier is not available for this transaction.');
      return;
    }
    try {
      setSavingFavorite(true);
      await sendMoneyApi.setWalletRecipientFavorite({
        recipient: recipientIdentifier,
        favorite: true,
      });
      setFavoriteSaved(true);
    } catch (error) {
      Alert.alert('Failed', extractApiErrorMessage(error, 'Could not save favorite right now.'));
    } finally {
      setSavingFavorite(false);
    }
  };

  const handleSendAgain = () => {
    if (!recipientIdentifier) {
      navigation.navigate('SendMoneyScreen');
      return;
    }
    navigation.navigate('SendMoneyAmountScreen', {
      recipient: recipientProfile ?? { name: recipientName, phone: recipientIdentifier, identifier: recipientIdentifier },
      recipientIdentifier,
    });
  };

  const handleCopyId = async () => {
    if (!transactionId) return;
    try {
      await Clipboard.setStringAsync(transactionId);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleGoDashboard = async () => {
    if (dashboardLoading) return;

    try {
      setDashboardLoading(true);
      const summary = await walletApi.getWalletSummary();
      const wallet = summary?.wallet && typeof summary.wallet === 'object' ? summary.wallet : {};
      const nextBalance = Number(wallet.available_balance ?? wallet.current_balance ?? wallet.balance ?? NaN);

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

  // Going back would land on the confirmed review, so back means done.
  const goDashboardRef = useRef(handleGoDashboard);
  goDashboardRef.current = handleGoDashboard;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void goDashboardRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const title = statusKind === 'failed' ? 'Transfer failed' : statusKind === 'pending' ? 'Transfer on its way' : 'Money sent';
  const statusLine = statusRefreshing
    ? 'Checking status…'
    : statusKind === 'failed'
      ? 'This transfer could not be completed'
      : isInstantCompleted
        ? 'Delivered instantly'
        : `Status: ${resolvedStatusText}`;

  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });
  const badgeScale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  const renderAction = (icon: AppIconName, label: string, onPress: () => void, options?: { busy?: boolean; active?: boolean }) => (
    <Pressable
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      onPress={onPress}
      disabled={options?.busy}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.actionCircle, options?.active && styles.actionCircleActive]}>
        {options?.busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <AppIcon
            name={icon}
            size={22}
            color={options?.active ? colors.accent : colors.primary}
            weight={options?.active ? 'fill' : undefined}
          />
        )}
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <Svg pointerEvents="none" style={styles.glow}>
        <Defs>
          <RadialGradient id="successGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={tone.color} stopOpacity={isDark ? 0.22 : 0.16} />
            <Stop offset="1" stopColor={tone.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="30%" rx="75%" ry="32%" fill="url(#successGlow)" />
      </Svg>

      <View style={styles.header}>
        <View style={styles.headerSpacer} />
        <Pressable
          style={styles.headerButton}
          onPress={() => void handleGoDashboard()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={6}
        >
          <AppIcon name="close" size={20} color={colors.text} weight="bold" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.badgeWrap}>
            <AnimatedView
              pointerEvents="none"
              style={[styles.ripple, { borderColor: tone.color, opacity: rippleOpacity, transform: [{ scale: rippleScale }] }]}
            />
            <AnimatedView style={[styles.badgeHalo, { backgroundColor: tone.soft, opacity: appear, transform: [{ scale: badgeScale }] }]}>
              <View style={[styles.badge, { backgroundColor: tone.color }]}>
                <AppIcon name={tone.icon} size={40} color={colors.white} weight="bold" />
              </View>
            </AnimatedView>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {formattedAmount}
          </Text>

          <View style={styles.toChip}>
            <UserAvatar
              user={{ avatar: recipientProfile?.avatar_url }}
              name={recipientName}
              size={26}
              imageSize={26}
              preferInitials
            />
            <Text style={styles.toText} numberOfLines={1}>
              to <Text style={styles.toName}>{recipientName}</Text>
            </Text>
          </View>

          <View style={[styles.statusPill, { backgroundColor: tone.soft }]}>
            {statusRefreshing ? (
              <ActivityIndicator size="small" color={tone.color} />
            ) : (
              <AppIcon
                name={statusKind === 'success' ? 'lightning' : statusKind === 'pending' ? 'clock' : 'alertCircle'}
                size={13}
                color={tone.color}
                weight="fill"
              />
            )}
            <Text style={[styles.statusText, { color: tone.color }]}>{statusLine}</Text>
          </View>
        </View>

        {statusError ? (
          <View style={styles.syncBanner}>
            <Text style={styles.syncText}>{statusError}</Text>
            <Pressable onPress={() => void handleRetryStatusSync()} disabled={retryingStatus || statusRefreshing} hitSlop={8}>
              <Text style={styles.syncAction}>{retryingStatus ? 'Retrying…' : 'Retry'}</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.actions}>
          <ReceiptActions
            details={details}
            transactionReference={transactionReference}
            renderTrigger={({ share, busy }) => renderAction('share', 'Share', share, { busy })}
          />
          {renderAction('send', 'Send again', handleSendAgain)}
          {renderAction('star', favoriteSaved ? 'Saved' : 'Favorite', () => void handleSaveFavorite(), {
            busy: savingFavorite,
            active: favoriteSaved,
          })}
        </View>

        {lifecycleSteps.length > 0 && !isInstantCompleted ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Progress</Text>
            {lifecycleSteps.map((step, index) => {
              const isDone = step.state === 'done';
              const isActive = step.state === 'active';
              const isFailed = step.state === 'failed';
              const dotColor = isFailed ? colors.danger : isDone ? colors.success : isActive ? colors.primary : colors.border;

              return (
                <View key={`${step.key}-${index}`} style={styles.timelineRow}>
                  <View style={styles.timelineRail}>
                    <View style={[styles.timelineDot, { borderColor: dotColor }, (isDone || isActive || isFailed) && { backgroundColor: dotColor }]}>
                      {isDone ? <AppIcon name="check" size={9} color={colors.white} weight="bold" /> : null}
                    </View>
                    {index < lifecycleSteps.length - 1 ? (
                      <View style={[styles.timelineLine, isDone && { backgroundColor: colors.success }]} />
                    ) : null}
                  </View>
                  <View style={styles.timelineBody}>
                    <Text style={[styles.timelineLabel, !isDone && !isActive && { color: colors.muted }]}>{step.label}</Text>
                    <Text style={styles.timelineTime}>{step.timestamp ? formatDateTime(step.timestamp) : 'Waiting for update'}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={[styles.row, styles.rowFirst]}>
            <Text style={styles.rowLabel}>To</Text>
            <View style={styles.rowRight}>
              <Text style={styles.rowValue} numberOfLines={1}>
                {recipientName}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {recipientSubtitle}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Amount</Text>
            <Text style={styles.rowValue}>{formattedAmount}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Fee</Text>
            {safeFee > 0 ? (
              <Text style={styles.rowValue}>{formatCurrencyAmount(safeFee, currencyCode)}</Text>
            ) : (
              <Text style={[styles.rowValue, { color: colors.success }]}>Free</Text>
            )}
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Total paid</Text>
            <Text style={styles.rowValueStrong}>{formatCurrencyAmount(total, currencyCode)}</Text>
          </View>
          {note ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Note</Text>
              <Text style={[styles.rowValue, styles.noteValue]} numberOfLines={2}>
                {note}
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Date</Text>
            <Text style={styles.rowValue}>{createdAt}</Text>
          </View>
          {transactionId ? (
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Transaction ID</Text>
              <Pressable
                style={styles.copyRow}
                onPress={() => void handleCopyId()}
                accessibilityRole="button"
                accessibilityLabel="Copy transaction ID"
                hitSlop={6}
              >
                <Text style={styles.rowValue} numberOfLines={1}>
                  {transactionId}
                </Text>
                <AppIcon
                  name={copied ? 'check' : 'copy'}
                  size={15}
                  color={copied ? colors.success : colors.primary}
                  weight={copied ? 'bold' : 'regular'}
                />
              </Pressable>
            </View>
          ) : null}

          {showMore
            ? moreRows.map((row) => (
                <View key={`${row.label}-${row.value}`} style={styles.row}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  <Text style={styles.rowValue} numberOfLines={2}>
                    {row.value}
                  </Text>
                </View>
              ))
            : null}

          {moreRows.length > 0 ? (
            <Pressable
              style={styles.moreButton}
              onPress={() => setShowMore((previous) => !previous)}
              accessibilityRole="button"
            >
              <Text style={styles.moreText}>{showMore ? 'Fewer details' : 'More details'}</Text>
              <AppIcon
                name="chevronDown"
                size={14}
                color={colors.primary}
                weight="bold"
                style={showMore ? { transform: [{ rotate: '180deg' }] } : undefined}
              />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
          onPress={() => void handleGoDashboard()}
          disabled={dashboardLoading}
          accessibilityRole="button"
        >
          {dashboardLoading ? <ActivityIndicator color={colors.white} /> : <Text style={styles.doneText}>Done</Text>}
        </Pressable>
        <Pressable
          style={styles.historyButton}
          onPress={() => navigation.navigate('SendMoneyHistoryScreen')}
          accessibilityRole="button"
          hitSlop={6}
        >
          <Text style={styles.historyText}>View in history</Text>
        </Pressable>
      </View>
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
    glow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 520,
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
    headerSpacer: {
      width: 44,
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
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
    },
    badgeWrap: {
      width: 132,
      height: 132,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ripple: {
      position: 'absolute',
      width: 88,
      height: 88,
      borderRadius: 44,
      borderWidth: 2,
    },
    badgeHalo: {
      width: 116,
      height: 116,
      borderRadius: 58,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.s,
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      marginTop: 4,
      fontSize: 44,
      lineHeight: 52,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    toChip: {
      marginTop: spacing.s + 4,
      maxWidth: '90%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 4,
      paddingRight: spacing.s + 6,
      height: 36,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    toName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusPill: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 30,
      borderRadius: radius.max,
    },
    statusText: {
      fontSize: 13,
      fontFamily: fonts.bold,
    },
    syncBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    syncText: {
      flex: 1,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    syncAction: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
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
    actionCircleActive: {
      backgroundColor: colors.accentSoft,
      borderColor: colors.accentSoft,
    },
    actionLabel: {
      marginTop: 6,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    card: {
      marginTop: spacing.l,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.xs,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      marginTop: spacing.s + 4,
      marginBottom: spacing.s,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    row: {
      minHeight: 46,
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
    rowRight: {
      flexShrink: 1,
      alignItems: 'flex-end',
    },
    rowValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowValueStrong: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowSub: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    noteValue: {
      fontFamily: fonts.regular,
      fontStyle: 'italic',
    },
    copyRow: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    moreButton: {
      height: 46,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    moreText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      minHeight: 48,
    },
    timelineRail: {
      width: 26,
      alignItems: 'center',
    },
    timelineDot: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      marginTop: 2,
    },
    timelineLine: {
      width: 2,
      flex: 1,
      marginVertical: 3,
      backgroundColor: colors.borderLight,
    },
    timelineBody: {
      flex: 1,
      paddingLeft: spacing.s,
      paddingBottom: spacing.s + 2,
    },
    timelineLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    timelineTime: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    doneButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    doneText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    historyButton: {
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    historyText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
