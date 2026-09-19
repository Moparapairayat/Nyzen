import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { Screen, fonts, radius, spacing } from '../../../components/ui';
import { AuthTheme, useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { AuthButton } from './AuthButton';
import {
  type DiditResolution,
  type DiditScreenStatus,
  type KycResult,
  isTerminalDiditStatus,
  readKycResult,
  toDiditScreenStatus,
} from './kycStatus';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Params = {
  KycDiditSessionScreen?: {
    forceNew?: boolean;
  };
};

type KycDiditRoute = RouteProp<Params, 'KycDiditSessionScreen'>;

/** 1: opening a session, 2: the camera flow, 3: waiting for the result. */
type Phase = 1 | 2 | 3;

const PHASES: Array<{ title: string; body: string; step: string }> = [
  { title: 'Setting up a secure check', body: 'This only takes a moment.', step: 'Secure session' },
  {
    title: 'Opening the camera',
    body: 'Follow the steps to scan your ID and take a selfie.',
    step: 'Your ID and selfie',
  },
  {
    title: 'Checking your details',
    body: 'Hold on while we get the result. Please keep the app open.',
    step: 'Confirming the result',
  },
];

function extractSessionTokenFromUrl(url: unknown): string | null {
  const input = String(url ?? '').trim();
  if (!input) return null;

  const queryIndex = input.indexOf('?');
  if (queryIndex >= 0) {
    const params = new URLSearchParams(input.slice(queryIndex + 1));
    const token = String(params.get('session_token') ?? params.get('token') ?? '').trim();
    if (token) return token;
  }

  const match = input.match(/\/session\/([^/?#]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1]).trim() || null;
  }

  return null;
}

function getDiditSdkModule(): any | null {
  try {
    return require('@didit-protocol/sdk-react-native');
  } catch {
    return null;
  }
}

function getDiditStartVerification(): ((sessionToken: string) => Promise<any>) | null {
  const sdkModule = getDiditSdkModule();
  if (!sdkModule) return null;

  if (typeof sdkModule?.startVerification === 'function') {
    return (sessionToken: string) => sdkModule.startVerification(sessionToken, { languageCode: 'en' });
  }

  const legacy = sdkModule?.DiditIdentitySDK ?? sdkModule?.default ?? sdkModule;
  if (legacy && typeof legacy.startVerification === 'function') {
    return async (sessionToken: string) => {
      try {
        return await legacy.startVerification({ sessionToken });
      } catch {
        return legacy.startVerification(sessionToken);
      }
    };
  }

  return null;
}

function statusFromSdkResult(result: any): DiditScreenStatus {
  const resultType = String(result?.type ?? '')
    .trim()
    .toLowerCase();
  if (resultType === 'cancelled' || resultType === 'canceled') return 'CANCELED';
  if (resultType === 'failed') return 'FAILED';
  if (resultType === 'completed') {
    return toDiditScreenStatus(result?.session?.status ?? result?.status);
  }
  return toDiditScreenStatus(
    result?.session?.status ?? result?.status ?? result?.decision ?? result?.result ?? resultType,
  );
}

function reasonFromSdkResult(result: any): string | null {
  const reason = String(result?.error?.message ?? result?.reason ?? result?.message ?? '').trim();
  return reason || null;
}

/** The identity check in progress: opens a Didit session, runs its camera flow, then waits for the answer. */
export function KycDiditSessionScreen() {
  return (
    <AuthTheme>
      <KycSession />
    </AuthTheme>
  );
}

function KycSession() {
  const navigation = useNavigation<any>();
  const route = useRoute<KycDiditRoute>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [phase, setPhase] = useState<Phase>(1);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const finalizedRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  useEffect(() => {
    let active = true;
    finalizedRef.current = false;
    setErrorText(null);
    setPhase(1);

    const finalize = (result: KycResult) => {
      if (!active || finalizedRef.current) return;
      finalizedRef.current = true;
      navigation.replace('KycSuccessScreen', {
        didit: {
          sessionId: sessionIdRef.current,
          status: result.status,
          reason: result.reason,
          resolution: result.resolution,
          canRetry: result.canRetry,
        },
      });
    };

    const pollStatus = async (attempts: number, intervalMs: number): Promise<KycResult | null> => {
      for (let i = 0; i < attempts; i += 1) {
        if (!active || finalizedRef.current) return null;
        try {
          const result = readKycResult(await userService.getDiditKycSessionStatus({ refresh: true }));
          if (isTerminalDiditStatus(result.status)) return result;
          if (active && !finalizedRef.current) setPhase(3);
        } catch {
          // Keep polling; a blip shouldn't end the check.
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      return null;
    };

    const run = async () => {
      try {
        const forceNew = Boolean(route.params?.forceNew || attempt > 0);
        const session = await userService.startDiditKycSession({ force_new: forceNew });
        sessionIdRef.current = String(session?.session_id ?? session?.didit?.session_id ?? '').trim() || null;

        const immediate = readKycResult(session);
        if (isTerminalDiditStatus(immediate.status)) {
          finalize(immediate);
          return;
        }

        const tokenDirect = String(session?.session_token ?? session?.didit?.session_token ?? '').trim();
        const tokenFromUrl = extractSessionTokenFromUrl(session?.verification_url ?? session?.didit?.verification_url);
        const sessionToken = tokenDirect || tokenFromUrl || '';

        if (!sessionToken) {
          setPhase(3);
          const terminal = await pollStatus(60, 2000);
          if (!finalizedRef.current) {
            finalize(terminal ?? { ...immediate, status: 'PENDING_REVIEW' });
          }
          return;
        }

        const startVerification = getDiditStartVerification();
        if (!startVerification) {
          throw new Error('Identity checks are not available in this version of the app. Please update NyZen.');
        }

        setPhase(2);
        const sdkResult = await startVerification(sessionToken);
        if (!active || finalizedRef.current) return;

        const resultStatus = statusFromSdkResult(sdkResult);
        const resultReason = reasonFromSdkResult(sdkResult);
        if (isTerminalDiditStatus(resultStatus)) {
          finalize({ status: resultStatus, reason: resultReason, resolution: null, canRetry: false });
          return;
        }

        setPhase(3);
        const terminal = await pollStatus(75, 2000);
        if (!finalizedRef.current) {
          finalize(
            terminal ?? {
              status: resultStatus === 'NOT_STARTED' ? 'PENDING_REVIEW' : resultStatus,
              reason: resultReason,
              resolution: null as DiditResolution | null,
              canRetry: false,
            },
          );
        }
      } catch (error) {
        if (!active || finalizedRef.current) return;
        setErrorText(extractApiErrorMessage(error, "We couldn't start the check. Please try again."));
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [attempt, navigation, route.params?.forceNew]);

  const leave = () => (navigation.canGoBack() ? navigation.goBack() : navigation.replace('KycScreen'));
  const current = PHASES[phase - 1];

  return (
    <Screen scroll={false} contentStyle={styles.body}>
      <View style={styles.hero}>
        <View style={styles.ring}>
          {errorText ? null : (
            <AnimatedView
              style={[
                StyleSheet.absoluteFill,
                styles.arc,
                { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] },
              ]}
            />
          )}
          <LinearGradient
            colors={errorText ? ['#F87171', '#B91C1C'] : ['#14B8A0', '#007A6C']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.badge}
          >
            <AppIcon name={errorText ? 'alertCircle' : 'shieldCheck'} size={40} color="#FFFFFF" />
          </LinearGradient>
        </View>

        <Text style={styles.title}>{errorText ? "We couldn't start the check" : current.title}</Text>
        <Text style={styles.subtitle}>{errorText ?? current.body}</Text>

        {errorText ? null : (
          <View style={styles.steps}>
            {PHASES.map((item, index) => {
              const number = (index + 1) as Phase;
              const done = number < phase;
              const now = number === phase;
              return (
                <View key={item.step} style={styles.step}>
                  <View style={[styles.stepMark, done && styles.stepDone, now && styles.stepNow]}>
                    {done ? (
                      <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" />
                    ) : now ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.stepNumber}>{number}</Text>
                    )}
                  </View>
                  <Text style={[styles.stepText, (done || now) && styles.stepTextOn]}>{item.step}</Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {errorText ? (
        <View style={styles.actions}>
          <AuthButton label="Try again" onPress={() => setAttempt((value) => value + 1)} />
          <AuthButton label="Not now" variant="glass" onPress={leave} />
        </View>
      ) : (
        <View style={styles.privacy}>
          <AppIcon name="lock" size={14} color={colors.muted} />
          <Text style={styles.privacyText}>Encrypted end to end and checked by Didit, our verification partner.</Text>
        </View>
      )}
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    body: {
      justifyContent: 'space-between',
      paddingBottom: spacing.m,
    },
    hero: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ring: {
      width: 132,
      height: 132,
      borderRadius: 66,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(47,211,181,0.10)',
    },
    arc: {
      borderRadius: 66,
      borderWidth: 3,
      borderColor: 'transparent',
      borderTopColor: colors.primaryLight,
      borderRightColor: 'rgba(94,220,196,0.35)',
    },
    badge: {
      width: 92,
      height: 92,
      borderRadius: 46,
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
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    steps: {
      marginTop: spacing.xl,
      alignSelf: 'stretch',
      gap: spacing.s + 4,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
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
    stepNumber: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    stepText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepTextOn: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    actions: {
      gap: spacing.s + 4,
    },
    privacy: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
    },
    privacyText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
