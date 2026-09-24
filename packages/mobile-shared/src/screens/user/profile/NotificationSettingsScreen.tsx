import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { PageHeader, fonts, radius, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';
import { formatCurrencyAmount, getActiveCurrency } from '../../../services/currencyStore';
import { haptics } from '../../../services/haptics';
import {
  getPushPermissionState,
  requestPushPermission,
  setPushSubscriptionEnabled,
} from '../../../services/notifications/oneSignal';
import { useTheme } from '../../../hooks/useTheme';

type Channel = { push: boolean; email: boolean };
type TopicKey = 'money' | 'requests' | 'cards' | 'security' | 'statements' | 'offers';

type Prefs = {
  pushEnabled: boolean;
  emailEnabled: boolean;
  topics: Record<TopicKey, Channel>;
  quiet: { enabled: boolean; from: string; to: string };
  lowBalance: { enabled: boolean; threshold: number };
  largePayment: { enabled: boolean; threshold: number };
};

const TOPICS: Array<{ key: TopicKey; icon: AppIconName; title: string; body: string; locked?: boolean }> = [
  { key: 'money', icon: 'transfer', title: 'Money in and out', body: 'Transfers, payments, top-ups and bills' },
  { key: 'requests', icon: 'request', title: 'Payment requests', body: 'When someone asks you to pay, or pays you' },
  { key: 'cards', icon: 'card', title: 'Card activity', body: 'Card payments, declines and freezes' },
  {
    key: 'security',
    icon: 'shieldCheck',
    title: 'Security and sign-ins',
    body: 'New devices, PIN and password changes',
    locked: true,
  },
  { key: 'statements', icon: 'statement', title: 'Monthly statement', body: 'When your statement is ready' },
  { key: 'offers', icon: 'giftCard', title: 'Offers and news', body: 'Rewards, deals and new features' },
];

const DEFAULTS: Prefs = {
  pushEnabled: true,
  emailEnabled: true,
  topics: {
    money: { push: true, email: true },
    requests: { push: true, email: false },
    cards: { push: true, email: false },
    security: { push: true, email: true },
    statements: { push: true, email: true },
    offers: { push: false, email: false },
  },
  quiet: { enabled: false, from: '22:00', to: '07:00' },
  lowBalance: { enabled: false, threshold: 25 },
  largePayment: { enabled: false, threshold: 500 },
};

const LOCAL_KEY = 'notification_prefs_v2';
const LOW_STEPS = [10, 25, 50, 100, 250];
const LARGE_STEPS = [100, 250, 500, 1000, 5000];

const toClock = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  const hours = Number.isFinite(h) ? h : 0;
  return `${hours % 12 || 12}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
};

const toDate = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
  return date;
};

const fromDate = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/** Merge what the server knows with what this phone remembers, the server winning where it has a say. */
function readPrefs(server: any, local: Partial<Prefs> | null): Prefs {
  const base: Prefs = {
    ...DEFAULTS,
    ...(local ?? {}),
    topics: { ...DEFAULTS.topics, ...(local?.topics ?? {}) },
    quiet: { ...DEFAULTS.quiet, ...(local?.quiet ?? {}) },
    lowBalance: { ...DEFAULTS.lowBalance, ...(local?.lowBalance ?? {}) },
    largePayment: { ...DEFAULTS.largePayment, ...(local?.largePayment ?? {}) },
  };
  if (!server || typeof server !== 'object') return base;
  const flag = (value: unknown, fallback: boolean) =>
    value === undefined || value === null ? fallback : Boolean(value);
  const next: Prefs = { ...base, topics: { ...base.topics } };
  next.pushEnabled = flag(server.push_enabled, base.pushEnabled);
  next.emailEnabled = flag(server.email_enabled ?? server.email_alerts, base.emailEnabled);
  if (server.transaction_alerts === false) next.topics.money = { push: false, email: false };
  if (server.promo_alerts === false || server.marketing_enabled === false)
    next.topics.offers = { push: false, email: false };
  if (server.channels && typeof server.channels === 'object') {
    (Object.keys(next.topics) as TopicKey[]).forEach((key) => {
      const channel = server.channels[key];
      if (channel && typeof channel === 'object') {
        next.topics[key] = {
          push: flag(channel.push, next.topics[key].push),
          email: flag(channel.email, next.topics[key].email),
        };
      }
    });
  }
  if (server.quiet_hours && typeof server.quiet_hours === 'object')
    next.quiet = { ...next.quiet, ...server.quiet_hours };
  if (server.low_balance && typeof server.low_balance === 'object')
    next.lowBalance = { ...next.lowBalance, ...server.low_balance };
  if (server.large_payment && typeof server.large_payment === 'object')
    next.largePayment = { ...next.largePayment, ...server.large_payment };
  // Security alerts always reach you by push.
  next.topics.security = { ...next.topics.security, push: true };
  return next;
}

/** What the server understands today, plus the detail it will learn to store. */
const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

const toPayload = (prefs: Prefs, currency: string) => ({
  push_enabled: prefs.pushEnabled,
  email_enabled: prefs.emailEnabled,
  email_alerts: prefs.emailEnabled,
  transaction_alerts: prefs.topics.money.push || prefs.topics.money.email,
  login_alerts: true,
  promo_alerts: prefs.topics.offers.push || prefs.topics.offers.email,
  marketing_enabled: prefs.topics.offers.push || prefs.topics.offers.email,
  channels: prefs.topics,
  // The phone's zone, so quiet hours follow the clock the person lives by.
  quiet_hours: { ...prefs.quiet, tz: deviceTimeZone() },
  low_balance: { ...prefs.lowBalance, currency },
  large_payment: { ...prefs.largePayment, currency },
});

type PhoneState = 'checking' | 'on' | 'blocked' | 'off' | 'unavailable';

/** Choose what NyZen tells you, how, and when to stay quiet. Changes save as you make them. */
export function NotificationSettingsScreen() {
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const currency = getActiveCurrency();

  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [phone, setPhone] = useState<PhoneState>('checking');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [timeSheet, setTimeSheet] = useState<'from' | 'to' | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstLoad = useRef(true);

  const settingsQuery = useQuery({
    queryKey: ['notification-settings'],
    queryFn: () => userService.getNotificationSettings(),
  });

  // Build the starting point once, from the server and this phone.
  useEffect(() => {
    if (prefs || settingsQuery.isLoading) return;
    let alive = true;
    SecureStore.getItemAsync(LOCAL_KEY)
      .catch(() => null)
      .then((raw) => {
        if (!alive) return;
        let local: Partial<Prefs> | null = null;
        try {
          local = raw ? JSON.parse(raw) : null;
        } catch {
          local = null;
        }
        setPrefs(readPrefs(settingsQuery.data?.settings ?? settingsQuery.data, local));
      });
    return () => {
      alive = false;
    };
  }, [prefs, settingsQuery.data, settingsQuery.isLoading]);

  const checkPhone = useCallback(async () => {
    if (Platform.OS === 'web') {
      setPhone('unavailable');
      return;
    }
    try {
      const state = await getPushPermissionState();
      setPhone(!state.configured ? 'unavailable' : !state.granted ? 'blocked' : state.optedIn ? 'on' : 'off');
    } catch {
      setPhone('unavailable');
    }
  }, []);

  // Coming back from the phone's settings may have changed the permission.
  useEffect(() => {
    void checkPhone();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void checkPhone();
    });
    return () => sub.remove();
  }, [checkPhone]);

  // Every change saves itself a moment later: on this phone at once, on the server shortly after.
  useEffect(() => {
    if (!prefs) return;
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    SecureStore.setItemAsync(LOCAL_KEY, JSON.stringify(prefs)).catch(() => undefined);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState('saving');
    saveTimer.current = setTimeout(async () => {
      try {
        await userService.updateNotificationSettings(toPayload(prefs, String(currency)));
        setSaveState('saved');
        setSaveError(null);
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      } catch (error) {
        setSaveState('error');
        setSaveError(extractApiErrorMessage(error, 'Could not save. We will try again with your next change.'));
      }
    }, 700);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [prefs, queryClient, currency]);

  useEffect(() => {
    if (saveState !== 'saved') return undefined;
    const timer = setTimeout(() => setSaveState('idle'), 1800);
    return () => clearTimeout(timer);
  }, [saveState]);

  const update = (change: (current: Prefs) => Prefs) => {
    haptics.select();
    setPrefs((current) => (current ? change(current) : current));
  };

  const turnOnPush = async () => {
    haptics.tap();
    if (phone === 'blocked') {
      void Linking.openSettings();
      return;
    }
    const status = await requestPushPermission();
    if (status === 'granted') {
      await setPushSubscriptionEnabled(true);
      update((current) => ({ ...current, pushEnabled: true }));
    } else if (status === 'denied') {
      void Linking.openSettings();
    }
    void checkPhone();
  };

  const togglePushMaster = async (next: boolean) => {
    if (next && phone !== 'on') {
      await turnOnPush();
      return;
    }
    await setPushSubscriptionEnabled(next).catch(() => false);
    update((current) => ({ ...current, pushEnabled: next }));
    void checkPhone();
  };

  const toggleChannel = (key: TopicKey, channel: keyof Channel) =>
    update((current) => {
      if (key === 'security' && channel === 'push') return current;
      const topic = current.topics[key];
      return { ...current, topics: { ...current.topics, [key]: { ...topic, [channel]: !topic[channel] } } };
    });

  const pickTime = (which: 'from' | 'to') => {
    if (!prefs) return;
    const value = toDate(prefs.quiet[which]);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        is24Hour: false,
        onChange: (event, date) => {
          if (event.type === 'set' && date)
            update((current) => ({ ...current, quiet: { ...current.quiet, [which]: fromDate(date) } }));
        },
      });
      return;
    }
    if (Platform.OS === 'web') {
      // No picker in the browser: step an hour at a time.
      const next = new Date(value.getTime() + 60 * 60 * 1000);
      update((current) => ({ ...current, quiet: { ...current.quiet, [which]: fromDate(next) } }));
      return;
    }
    setTimeSheet(which);
  };

  if (!prefs) {
    return (
      <SafeAreaView style={styles.safe}>
        <PageHeader title="Notifications" onBack={() => navigation.goBack()} />
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  const pushLive = prefs.pushEnabled && phone === 'on';
  const status =
    phone === 'on' && prefs.pushEnabled
      ? {
          tone: 'ok' as const,
          icon: 'bell' as AppIconName,
          title: 'Notifications are on',
          body: prefs.quiet.enabled
            ? `Quiet from ${toClock(prefs.quiet.from)} to ${toClock(prefs.quiet.to)}.`
            : 'You get instant alerts on this phone.',
        }
      : phone === 'blocked'
        ? {
            tone: 'warn' as const,
            icon: 'bell' as AppIconName,
            title: 'Blocked on this phone',
            body: 'Allow NyZen in your phone settings to get payment and security alerts.',
          }
        : phone === 'unavailable'
          ? {
              tone: 'muted' as const,
              icon: 'bell' as AppIconName,
              title: 'Push isn’t available here',
              body: 'You will still see everything in your Notifications.',
            }
          : {
              tone: 'warn' as const,
              icon: 'bell' as AppIconName,
              title: 'Push is off',
              body: 'Turn it on so you never miss money coming in or a security alert.',
            };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title="Notifications"
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : undefined)}
        right={
          <View style={styles.saveSlot}>
            {saveState === 'saving' ? <ActivityIndicator size="small" color={colors.muted} /> : null}
            {saveState === 'saved' ? (
              <View style={styles.savedChip}>
                <AppIcon name="check" size={12} color={colors.success} weight="bold" />
                <Text style={styles.savedText}>Saved</Text>
              </View>
            ) : null}
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.status,
            status.tone === 'ok' ? styles.statusOk : status.tone === 'warn' ? styles.statusWarn : null,
          ]}
        >
          <View style={[styles.statusIcon, status.tone === 'ok' ? styles.statusIconOk : styles.statusIconWarn]}>
            <AppIcon
              name={status.icon}
              size={22}
              color={status.tone === 'ok' ? colors.white : '#B45309'}
              weight="fill"
            />
          </View>
          <View style={styles.statusText}>
            <Text style={styles.statusTitle}>{status.title}</Text>
            <Text style={styles.statusBody}>{status.body}</Text>
          </View>
          {phone === 'checking' ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : phone === 'blocked' || phone === 'off' || (phone === 'on' && !prefs.pushEnabled) ? (
            <Pressable
              style={({ pressed }) => [styles.turnOn, pressed && styles.pressed]}
              onPress={() => void (phone === 'on' ? togglePushMaster(true) : turnOnPush())}
              accessibilityRole="button"
            >
              <Text style={styles.turnOnText}>{phone === 'blocked' ? 'Settings' : 'Turn on'}</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.section}>HOW WE REACH YOU</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <AppIcon name="bell" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Push on this phone</Text>
              <Text style={styles.rowBody}>Instant, even when the app is closed</Text>
            </View>
            <Switch
              value={pushLive}
              onValueChange={(next) => void togglePushMaster(next)}
              disabled={phone === 'unavailable' || phone === 'checking'}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={pushLive ? colors.primary : '#FFFFFF'}
            />
          </View>
          <View style={[styles.row, styles.rowDivider]}>
            <View style={styles.rowIcon}>
              <AppIcon name="mail" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Email</Text>
              <Text style={styles.rowBody}>Receipts and a copy of important alerts</Text>
            </View>
            <Switch
              value={prefs.emailEnabled}
              onValueChange={(next) => update((current) => ({ ...current, emailEnabled: next }))}
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={prefs.emailEnabled ? colors.primary : '#FFFFFF'}
            />
          </View>
        </View>

        <Text style={styles.section}>WHAT TO TELL YOU</Text>
        <View style={styles.card}>
          {TOPICS.map((topic, index) => {
            const channel = prefs.topics[topic.key];
            const off = !channel.push && !channel.email;
            return (
              <View key={topic.key} style={[styles.topic, index > 0 && styles.rowDivider]}>
                <View style={[styles.rowIcon, off && styles.rowIconOff]}>
                  <AppIcon name={topic.icon} size={18} color={off ? colors.muted : colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, off && styles.rowTitleOff]}>{topic.title}</Text>
                  <Text style={styles.rowBody}>{off ? 'Off · only in your Notifications' : topic.body}</Text>
                  <View style={styles.channels}>
                    {(['push', 'email'] as const).map((key) => {
                      const on = channel[key];
                      const locked = topic.locked && key === 'push';
                      const muted = (key === 'push' && !prefs.pushEnabled) || (key === 'email' && !prefs.emailEnabled);
                      return (
                        <Pressable
                          key={key}
                          style={[styles.channel, on && styles.channelOn, muted && on && styles.channelMuted]}
                          onPress={() => toggleChannel(topic.key, key)}
                          disabled={locked}
                          accessibilityRole="switch"
                          accessibilityState={{ checked: on, disabled: locked }}
                          accessibilityLabel={`${topic.title} by ${key}`}
                        >
                          <AppIcon
                            name={locked ? 'lock' : on ? 'check' : key === 'push' ? 'bell' : 'mail'}
                            size={12}
                            color={on ? colors.white : colors.muted}
                            weight="bold"
                          />
                          <Text style={[styles.channelText, on && styles.channelTextOn]}>
                            {key === 'push' ? 'Push' : 'Email'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            );
          })}
        </View>
        <Text style={styles.note}>
          Security alerts always reach you by push, so nobody can hide a sign-in from you.
        </Text>

        <Text style={styles.section}>SMART ALERTS</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <AppIcon name="wallet" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Low balance</Text>
              <Text style={styles.rowBody}>
                {prefs.lowBalance.enabled
                  ? `When your balance drops below ${formatCurrencyAmount(prefs.lowBalance.threshold, currency as any)}`
                  : 'Get a heads-up before you run low'}
              </Text>
            </View>
            <Switch
              value={prefs.lowBalance.enabled}
              onValueChange={(next) =>
                update((current) => ({ ...current, lowBalance: { ...current.lowBalance, enabled: next } }))
              }
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={prefs.lowBalance.enabled ? colors.primary : '#FFFFFF'}
            />
          </View>
          {prefs.lowBalance.enabled ? (
            <View style={styles.steps}>
              {LOW_STEPS.map((value) => {
                const on = prefs.lowBalance.threshold === value;
                return (
                  <Pressable
                    key={value}
                    style={[styles.step, on && styles.stepOn]}
                    onPress={() =>
                      update((current) => ({ ...current, lowBalance: { ...current.lowBalance, threshold: value } }))
                    }
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>
                      {formatCurrencyAmount(value, currency as any).replace(/\.00$/, '')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={[styles.row, styles.rowDivider]}>
            <View style={styles.rowIcon}>
              <AppIcon name="warning" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Large payments</Text>
              <Text style={styles.rowBody}>
                {prefs.largePayment.enabled
                  ? `Any payment over ${formatCurrencyAmount(prefs.largePayment.threshold, currency as any)}`
                  : 'An extra alert for big amounts leaving your wallet'}
              </Text>
            </View>
            <Switch
              value={prefs.largePayment.enabled}
              onValueChange={(next) =>
                update((current) => ({ ...current, largePayment: { ...current.largePayment, enabled: next } }))
              }
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={prefs.largePayment.enabled ? colors.primary : '#FFFFFF'}
            />
          </View>
          {prefs.largePayment.enabled ? (
            <View style={styles.steps}>
              {LARGE_STEPS.map((value) => {
                const on = prefs.largePayment.threshold === value;
                return (
                  <Pressable
                    key={value}
                    style={[styles.step, on && styles.stepOn]}
                    onPress={() =>
                      update((current) => ({ ...current, largePayment: { ...current.largePayment, threshold: value } }))
                    }
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.stepText, on && styles.stepTextOn]}>
                      {formatCurrencyAmount(value, currency as any).replace(/\.00$/, '')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        <Text style={styles.section}>QUIET HOURS</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <AppIcon name="moon" size={18} color={colors.primary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Pause push at night</Text>
              <Text style={styles.rowBody}>Alerts wait in your Notifications until morning</Text>
            </View>
            <Switch
              value={prefs.quiet.enabled}
              onValueChange={(next) =>
                update((current) => ({ ...current, quiet: { ...current.quiet, enabled: next } }))
              }
              trackColor={{ false: colors.border, true: colors.primaryLight }}
              thumbColor={prefs.quiet.enabled ? colors.primary : '#FFFFFF'}
            />
          </View>
          {prefs.quiet.enabled ? (
            <View style={styles.times}>
              {(['from', 'to'] as const).map((which) => (
                <Pressable
                  key={which}
                  style={({ pressed }) => [styles.time, pressed && styles.pressed]}
                  onPress={() => pickTime(which)}
                  accessibilityRole="button"
                >
                  <Text style={styles.timeLabel}>{which === 'from' ? 'From' : 'Until'}</Text>
                  <Text style={styles.timeValue}>{toClock(prefs.quiet[which])}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        {prefs.quiet.enabled ? (
          <Text style={styles.note}>Security alerts still come through during quiet hours.</Text>
        ) : null}

        {saveState === 'error' && saveError ? (
          <View style={styles.errorBanner}>
            <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
            <Text style={styles.errorText}>{saveError}</Text>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={timeSheet !== null} transparent animationType="slide" onRequestClose={() => setTimeSheet(null)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setTimeSheet(null)} accessibilityLabel="Close" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{timeSheet === 'from' ? 'Quiet from' : 'Quiet until'}</Text>
            {timeSheet ? (
              <DateTimePicker
                value={toDate(prefs.quiet[timeSheet])}
                mode="time"
                display="spinner"
                onChange={(_event, date) => {
                  if (date && timeSheet)
                    setPrefs((current) =>
                      current ? { ...current, quiet: { ...current.quiet, [timeSheet]: fromDate(date) } } : current,
                    );
                }}
              />
            ) : null}
            <Pressable style={styles.sheetDone} onPress={() => setTimeSheet(null)} accessibilityRole="button">
              <Text style={styles.sheetDoneText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xl,
    },
    pressed: {
      opacity: 0.8,
    },
    saveSlot: {
      width: 64,
      alignItems: 'flex-end',
      justifyContent: 'center',
    },
    savedChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.max,
      backgroundColor: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8',
    },
    savedText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    status: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    statusOk: {
      backgroundColor: colors.primarySoft,
      borderColor: 'transparent',
    },
    statusWarn: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.12)' : '#FEF7E6',
      borderColor: isDark ? 'rgba(251,191,36,0.3)' : '#F6D9A6',
    },
    statusIcon: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusIconOk: {
      backgroundColor: colors.primary,
    },
    statusIconWarn: {
      backgroundColor: isDark ? 'rgba(251,191,36,0.2)' : '#FDE9B8',
    },
    statusText: {
      flex: 1,
    },
    statusTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusBody: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    turnOn: {
      paddingHorizontal: 14,
      height: 36,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    turnOnText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    section: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      marginLeft: spacing.xs,
      fontSize: 12,
      letterSpacing: 0.8,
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
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 6,
    },
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowIconOff: {
      backgroundColor: colors.surfaceAlt,
    },
    rowText: {
      flex: 1,
    },
    rowTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowTitleOff: {
      color: colors.muted,
    },
    rowBody: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    topic: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 6,
    },
    channels: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    channel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 30,
      paddingHorizontal: 12,
      borderRadius: radius.max,
      backgroundColor: colors.surfaceAlt,
    },
    channelOn: {
      backgroundColor: colors.primary,
    },
    channelMuted: {
      opacity: 0.45,
    },
    channelText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    channelTextOn: {
      color: colors.white,
    },
    note: {
      marginTop: spacing.s,
      marginHorizontal: spacing.xs,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    steps: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      paddingHorizontal: spacing.m - 2,
      paddingBottom: spacing.s + 6,
      paddingLeft: spacing.m - 2 + 38 + spacing.s + 4,
    },
    step: {
      height: 32,
      paddingHorizontal: 12,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
    },
    stepOn: {
      backgroundColor: colors.text,
    },
    stepText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    stepTextOn: {
      color: colors.background,
    },
    times: {
      flexDirection: 'row',
      gap: spacing.s + 2,
      paddingHorizontal: spacing.m - 2,
      paddingBottom: spacing.s + 6,
    },
    time: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
    },
    timeLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    timeValue: {
      marginTop: 2,
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    errorBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.danger,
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
    sheetTitle: {
      fontSize: 18,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetDone: {
      marginTop: spacing.s,
      height: 50,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    sheetDoneText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
  });
