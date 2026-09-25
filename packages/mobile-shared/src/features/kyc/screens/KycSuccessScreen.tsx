import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { Screen, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { AuthTheme, useTheme } from '../../../lib/hooks/useTheme';
import { userService } from '../../../lib/api/user';
import { authService } from '../../../lib/api/auth';
import { AuthButton } from '../../auth/components/AuthButton';
import { AuthSuccessMark } from '../../auth/components/AuthBits';
import {
  type DiditResolution,
  type DiditScreenStatus,
  isTerminalDiditStatus,
  readKycResult,
  toDiditScreenStatus,
} from '../kycStatus';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Params = {
  KycSuccessScreen?: {
    didit?: {
      sessionId?: string | null;
      status?: string;
      reason?: string | null;
      resolution?: DiditResolution | null;
      canRetry?: boolean;
    };
  };
};

type KycSuccessRoute = RouteProp<Params, 'KycSuccessScreen'>;

type Look = 'approved' | 'checking' | 'problem';

function lookFor(status: DiditScreenStatus): Look {
  if (status === 'APPROVED') return 'approved';
  if (status === 'REJECTED' || status === 'FAILED' || status === 'CANCELED') return 'problem';
  return 'checking';
}

const PROBLEM_COPY: Record<string, { title: string; body: string }> = {
  REJECTED: {
    title: "We couldn't verify you",
    body: "The details didn't pass our check. This is often a blurry photo or glare on the ID.",
  },
  FAILED: {
    title: 'Something went wrong',
    body: "The check didn't finish on our side. Please try again.",
  },
  CANCELED: {
    title: 'Verification stopped',
    body: "You left before the end. Start again whenever you're ready. It only takes a couple of minutes.",
  },
};

/** Where the identity check stands: verified, still being checked, or needing another go. */
export function KycSuccessScreen() {
  return (
    <AuthTheme>
      <KycStatus />
    </AuthTheme>
  );
}

function KycStatus() {
  const navigation = useNavigation<any>();
  const route = useRoute<KycSuccessRoute>();
  const { updateStage, updateSession, session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = route.params?.didit;

  const [status, setStatus] = useState<DiditScreenStatus>(toDiditScreenStatus(params?.status ?? 'PENDING_REVIEW'));
  const [reason, setReason] = useState<string | null>(params?.reason ?? null);
  const [resolution, setResolution] = useState<DiditResolution | null>(params?.resolution ?? null);
  const [canRetry, setCanRetry] = useState(Boolean(params?.canRetry));
  const [checking, setChecking] = useState(false);
  const approvalSynced = useRef(false);
  const pulse = useRef(new Animated.Value(0)).current;

  // Still on the sign-up screens (a new account, or verification asked for at launch)?
  const inSignup = Boolean(session?.stage && session.stage !== 'ready');
  const look = lookFor(status);

  // Pick up the verified flag, but stay here so they see the good news.
  const syncApproved = useCallback(async () => {
    if (approvalSynced.current) return;
    approvalSynced.current = true;
    try {
      const me = await authService.me();
      const latestUser = me.data?.user;
      if (latestUser) {
        await updateSession({ user: { ...(session?.user ?? {}), ...latestUser }, stage: session?.stage });
      }
    } catch {
      // The app refreshes the account on its own later.
    }
  }, [session?.stage, session?.user, updateSession]);

  const refresh = useCallback(async (): Promise<DiditScreenStatus | null> => {
    try {
      const result = readKycResult(await userService.getDiditKycSessionStatus({ refresh: true }));
      setStatus(result.status);
      setReason(result.reason);
      setResolution(result.resolution);
      setCanRetry(result.canRetry);
      return result.status;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (status === 'APPROVED') void syncApproved();
  }, [status, syncApproved]);

  // While it's being checked, ask again every few seconds for a couple of minutes.
  useEffect(() => {
    if (isTerminalDiditStatus(status)) return undefined;
    let active = true;
    (async () => {
      setChecking(true);
      for (let i = 0; i < 60 && active; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
        if (!active) return;
        const next = await refresh();
        if (next && isTerminalDiditStatus(next)) break;
      }
      if (active) setChecking(false);
    })();
    return () => {
      active = false;
    };
  }, [refresh, status]);

  useEffect(() => {
    if (look !== 'checking') return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1200, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [look, pulse]);

  const leave = () => {
    if (inSignup) {
      void updateStage('ready');
      return;
    }
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('DashboardScreen');
  };

  const retry = () => navigation.replace('KycDiditSessionScreen', { forceNew: canRetry || look === 'problem' });

  const firstName = String((session?.user as any)?.firstname ?? '').trim();
  const tips = Array.isArray(resolution?.tips)
    ? resolution!.tips!.map((tip) => String(tip ?? '').trim()).filter(Boolean)
    : [];
  const problem = PROBLEM_COPY[status] ?? PROBLEM_COPY.FAILED;

  const title =
    look === 'approved' ? "You're verified" : look === 'checking' ? "We're checking your details" : problem.title;
  const body =
    look === 'approved'
      ? `Thanks${firstName ? `, ${firstName}` : ''}. Your card, transfers and higher limits are now unlocked.`
      : look === 'checking'
        ? "This usually takes a few minutes, but can take up to 24 hours. We'll let you know when it's done."
        : problem.body;

  const unlocked: Array<{ icon: AppIconName; label: string }> = [
    { icon: 'card', label: 'Virtual Visa and Mastercard cards' },
    { icon: 'send', label: 'Send money to anyone' },
    { icon: 'chart', label: 'Higher limits' },
  ];

  return (
    <Screen scroll={false} contentStyle={styles.body}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          {look === 'approved' ? (
            <AuthSuccessMark icon="shieldCheck" />
          ) : look === 'checking' ? (
            <View style={styles.mark}>
              <AnimatedView
                style={[
                  StyleSheet.absoluteFill,
                  styles.halo,
                  {
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
                    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.06] }) }],
                  },
                ]}
              />
              <LinearGradient
                colors={['#14B8A0', '#007A6C']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.badge}
              >
                <AppIcon name="clock" size={36} color="#FFFFFF" />
              </LinearGradient>
            </View>
          ) : (
            <View style={[styles.mark, styles.problemHalo]}>
              <LinearGradient
                colors={['#F87171', '#B91C1C']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.badge}
              >
                <AppIcon name="alertCircle" size={36} color="#FFFFFF" />
              </LinearGradient>
            </View>
          )}
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{body}</Text>
        </View>

        {look === 'approved' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Now unlocked</Text>
            {unlocked.map((item) => (
              <View key={item.label} style={styles.row}>
                <View style={styles.rowIcon}>
                  <AppIcon name={item.icon} size={16} color={colors.primaryLight} />
                </View>
                <Text style={styles.rowText}>{item.label}</Text>
                <AppIcon name="checkCircle" size={18} color={colors.success} weight="fill" />
              </View>
            ))}
          </View>
        ) : null}

        {look === 'checking' ? (
          <View style={styles.card}>
            {[
              { label: 'Documents received', state: 'done' },
              { label: 'Checking your ID and selfie', state: 'now' },
              { label: 'Result', state: 'later' },
            ].map((item) => (
              <View key={item.label} style={styles.row}>
                <View
                  style={[
                    styles.stepMark,
                    item.state === 'done' && styles.stepDone,
                    item.state === 'now' && styles.stepNow,
                  ]}
                >
                  {item.state === 'done' ? (
                    <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" />
                  ) : item.state === 'now' ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : null}
                </View>
                <Text style={[styles.rowText, item.state === 'later' && styles.rowMuted]}>{item.label}</Text>
              </View>
            ))}
            <Text style={styles.live}>
              {checking ? 'Looking for an update…' : 'No news yet. Check again any time.'}
            </Text>
          </View>
        ) : null}

        {look === 'problem' ? (
          <>
            {reason ? (
              <View style={styles.reason}>
                <AppIcon name="info" size={16} color={colors.warning} />
                <Text style={styles.reasonText}>{reason}</Text>
              </View>
            ) : null}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>For your next try</Text>
              {(tips.length
                ? tips
                : [
                    'Use the original ID, not a photocopy or a screen',
                    'Make sure all four corners are in the frame',
                    'Avoid glare: tilt the ID away from lights',
                    'Face the camera in good light, with nothing covering your face',
                  ]
              ).map((tip) => (
                <View key={tip} style={styles.tip}>
                  <AppIcon name="check" size={14} color={colors.primaryLight} weight="bold" />
                  <Text style={styles.tipText}>{tip}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {look === 'approved' ? (
          inSignup ? (
            <AuthButton label="Continue to NyZen" onPress={leave} />
          ) : (
            <>
              <AuthButton label="Get your card" icon="card" onPress={() => navigation.navigate('VirtualCardsScreen')} />
              <AuthButton label="Back to home" variant="glass" onPress={() => navigation.navigate('DashboardScreen')} />
            </>
          )
        ) : look === 'checking' ? (
          <>
            <AuthButton label="Done" onPress={leave} />
            <AuthButton label="Check again" variant="glass" onPress={() => void refresh()} disabled={checking} />
          </>
        ) : (
          <>
            <AuthButton label="Try again" onPress={retry} />
            <AuthButton label="Not now" variant="glass" onPress={leave} />
          </>
        )}
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    body: {
      paddingTop: 0,
      paddingBottom: spacing.m,
    },
    scroll: {
      paddingTop: spacing.l,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
    },
    mark: {
      width: 124,
      height: 124,
      alignItems: 'center',
      justifyContent: 'center',
    },
    halo: {
      borderRadius: 62,
      backgroundColor: 'rgba(47,211,181,0.16)',
    },
    problemHalo: {
      borderRadius: 62,
      backgroundColor: 'rgba(248,113,113,0.14)',
    },
    badge: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 26,
      lineHeight: 32,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.s,
      textAlign: 'center',
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    card: {
      marginTop: spacing.l,
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    rowIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    rowText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMuted: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepMark: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    stepDone: {
      backgroundColor: colors.success,
    },
    stepNow: {
      backgroundColor: colors.primary,
    },
    live: {
      marginTop: 2,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    reason: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: 'rgba(251,191,36,0.12)',
    },
    reasonText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    tip: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    tipText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footer: {
      gap: spacing.s + 4,
      paddingTop: spacing.s,
    },
  });
