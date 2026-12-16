import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { AppIcon } from '../../../ui/AppIcon';
import { UserAvatar, fonts, radius, spacing } from '../../../ui';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { refreshMoneyData } from '../../../lib/api/queryClient';
import { useTheme } from '../../../lib/hooks/useTheme';
import { clearTransactionProcessingTask, getTransactionProcessingTask } from '../transactionProcessing';

type RouteParams = {
  taskId?: string;
};

type Phase = 'processing' | 'done' | 'failed' | 'missing';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const ORB = 128;
const RING_STROKE = 5;
const RING_RADIUS = (ORB - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function TransactionProcessingScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { taskId } = (route.params ?? {}) as RouteParams;
  const task = taskId ? getTransactionProcessingTask(taskId) : undefined;
  const spin = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const [activeStep, setActiveStep] = useState(0);
  const [phase, setPhase] = useState<Phase>('processing');
  const [errorText, setErrorText] = useState('');

  const steps = task?.steps?.length ? task.steps : ['Securing request', 'Verifying details', 'Finalizing transaction'];
  const accent = task?.accent ?? colors.primary;
  const working = phase === 'processing' || phase === 'done';

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: true }),
    );
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    spinLoop.start();
    breatheLoop.start();
    return () => {
      spinLoop.stop();
      breatheLoop.stop();
    };
  }, [breathe, spin]);

  useEffect(() => {
    if (!task) {
      setPhase('missing');
      setErrorText('This processing session is no longer available. Please retry the transaction from the previous screen.');
      return;
    }

    let mounted = true;
    // Steps walk forward and wait on the last one until the request settles.
    const interval = setInterval(() => {
      setActiveStep((current) => Math.min(current + 1, steps.length - 1));
    }, 850);

    const run = async () => {
      try {
        const [result] = await Promise.all([task.execute(), delay(Math.max(900, task.minDurationMs ?? 1800))]);
        // The money has moved, even if this screen is no longer on show.
        refreshMoneyData();
        if (!mounted) return;
        clearInterval(interval);
        setActiveStep(steps.length);
        setPhase('done');
        await delay(450);
        if (!mounted) return;
        clearTransactionProcessingTask(taskId!);
        navigation.replace(result.nextScreen, result.nextParams ?? {});
      } catch (error: any) {
        if (!mounted) return;
        clearInterval(interval);
        setPhase('failed');
        setErrorText(extractApiErrorMessage(error, 'Transaction processing failed. Please try again.'));
      }
    };

    void run();

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [navigation, steps.length, task, taskId]);

  // Leaving mid-request would orphan it, so back only works once it has failed.
  const workingRef = useRef(working);
  workingRef.current = working;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => workingRef.current);
    return () => subscription.remove();
  }, []);

  const spinRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const breatheScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });

  const failed = phase === 'failed' || phase === 'missing';
  const ringColor = failed ? colors.danger : phase === 'done' ? colors.success : accent;
  const title = phase === 'missing' ? 'Session expired' : phase === 'failed' ? 'Something went wrong' : task?.title ?? 'Processing';
  const subtitle = failed
    ? errorText
    : phase === 'done'
      ? 'All done.'
      : task?.subtitle ?? 'NyZen is securing your transaction.';
  const summary = task?.summary;
  const centerIcon = failed ? 'close' : phase === 'done' ? 'check' : task?.icon ?? 'shieldCheck';

  return (
    <SafeAreaView style={styles.safe}>
      <Svg pointerEvents="none" style={styles.glow}>
        <Defs>
          <RadialGradient id="processingGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={ringColor} stopOpacity={isDark ? 0.2 : 0.14} />
            <Stop offset="1" stopColor={ringColor} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="34%" rx="80%" ry="34%" fill="url(#processingGlow)" />
      </Svg>

      <View style={styles.content}>
        <View style={styles.orb}>
          <Svg width={ORB} height={ORB} style={StyleSheet.absoluteFill}>
            <Circle cx={ORB / 2} cy={ORB / 2} r={RING_RADIUS} stroke={colors.borderLight} strokeWidth={RING_STROKE} fill="none" />
            {!working || phase === 'done' ? (
              <Circle cx={ORB / 2} cy={ORB / 2} r={RING_RADIUS} stroke={ringColor} strokeWidth={RING_STROKE} fill="none" />
            ) : null}
          </Svg>
          {phase === 'processing' ? (
            <AnimatedView style={[StyleSheet.absoluteFill, { transform: [{ rotate: spinRotate }] }]}>
              <Svg width={ORB} height={ORB}>
                <Circle
                  cx={ORB / 2}
                  cy={ORB / 2}
                  r={RING_RADIUS}
                  stroke={ringColor}
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${RING_LENGTH * 0.28} ${RING_LENGTH}`}
                  fill="none"
                />
              </Svg>
            </AnimatedView>
          ) : null}
          <AnimatedView
            style={[
              styles.orbInner,
              { backgroundColor: failed ? colors.danger : phase === 'done' ? colors.success : accent },
              phase === 'processing' && { transform: [{ scale: breatheScale }] },
            ]}
          >
            <AppIcon name={centerIcon} size={38} color={colors.white} weight={failed || phase === 'done' ? 'bold' : 'fill'} />
          </AnimatedView>
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {summary && !failed ? (
          <View style={styles.summary}>
            <Text style={styles.summaryAmount} numberOfLines={1} adjustsFontSizeToFit>
              {summary.amount}
            </Text>
            {summary.name ? (
              <View style={styles.summaryTo}>
                <UserAvatar user={{ avatar: summary.avatarUrl }} name={summary.name} size={24} imageSize={24} preferInitials />
                <Text style={styles.summaryText} numberOfLines={1}>
                  to <Text style={styles.summaryName}>{summary.name}</Text>
                </Text>
              </View>
            ) : summary.caption ? (
              <Text style={styles.summaryText}>{summary.caption}</Text>
            ) : null}
          </View>
        ) : null}

        {!failed ? (
          <View style={styles.steps}>
            {steps.map((step, index) => {
              const isDone = index < activeStep;
              const isActive = index === activeStep && phase === 'processing';
              return (
                <View key={`${step}-${index}`} style={styles.stepRow}>
                  <View style={styles.stepMark}>
                    {isDone ? (
                      <View style={[styles.stepDot, { backgroundColor: colors.success }]}>
                        <AppIcon name="check" size={11} color={colors.white} weight="bold" />
                      </View>
                    ) : isActive ? (
                      <ActivityIndicator size="small" color={accent} />
                    ) : (
                      <View style={[styles.stepDot, styles.stepDotTodo]} />
                    )}
                  </View>
                  <Text style={[styles.stepText, isActive && styles.stepTextActive, !isDone && !isActive && styles.stepTextTodo]}>
                    {step}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>

      {failed ? (
        <View style={styles.footer}>
          <Pressable
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('DashboardScreen'))}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => navigation.navigate('DashboardScreen')}
            accessibilityRole="button"
            hitSlop={6}
          >
            <Text style={styles.secondaryText}>Back to home</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.secureRow}>
          <AppIcon name="lock" size={13} color={colors.muted} weight="fill" />
          <Text style={styles.secureText}>Secured by NyZen · Please don't close the app</Text>
        </View>
      )}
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
      height: 560,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.98 }],
    },
    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    orb: {
      width: ORB,
      height: ORB,
      alignItems: 'center',
      justifyContent: 'center',
    },
    orbInner: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      maxWidth: 320,
      textAlign: 'center',
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summary: {
      marginTop: spacing.l,
      alignItems: 'center',
    },
    summaryAmount: {
      fontSize: 34,
      lineHeight: 42,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    summaryTo: {
      marginTop: spacing.s,
      maxWidth: 300,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingLeft: 4,
      paddingRight: spacing.s + 6,
      height: 34,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    summaryText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    summaryName: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    steps: {
      marginTop: spacing.xl,
      maxWidth: 360,
      width: '100%',
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    stepRow: {
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    stepMark: {
      width: 22,
      alignItems: 'center',
    },
    stepDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepDotTodo: {
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: colors.border,
    },
    stepText: {
      flex: 1,
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    stepTextActive: {
      fontFamily: fonts.bold,
    },
    stepTextTodo: {
      color: colors.muted,
    },
    secureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: spacing.m,
    },
    secureText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.xs,
    },
    primaryButton: {
      height: 54,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.white,
    },
    secondaryButton: {
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
