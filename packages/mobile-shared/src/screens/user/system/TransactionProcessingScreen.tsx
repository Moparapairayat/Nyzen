import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';
import {
  clearTransactionProcessingTask,
  getTransactionProcessingTask,
} from './transactionProcessing';

type RouteParams = {
  taskId?: string;
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const AnimatedView = Animated.View as any;

export function TransactionProcessingScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, gradients, shadows, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark, shadows), [colors, isDark, shadows]);
  const { taskId } = (route.params ?? {}) as RouteParams;
  const task = taskId ? getTransactionProcessingTask(taskId) : undefined;
  const pulse = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;
  const [activeStep, setActiveStep] = useState(0);
  const [phase, setPhase] = useState<'processing' | 'failed' | 'missing'>('processing');
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState(false);

  const steps = task?.steps?.length ? task.steps : ['Securing request', 'Verifying details', 'Finalizing transaction'];

  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1100,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    const rotateLoop = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );

    pulseLoop.start();
    rotateLoop.start();
    return () => {
      pulseLoop.stop();
      rotateLoop.stop();
    };
  }, [pulse, rotate]);

  useEffect(() => {
    if (!task) {
      setPhase('missing');
      setErrorText('This processing session is no longer available. Please retry the transaction from the previous screen.');
      return;
    }

    let mounted = true;
    let interval: ReturnType<typeof setInterval> | null = null;

    const run = async () => {
      try {
        setBusy(true);
        interval = setInterval(() => {
          setActiveStep((current) => (current + 1) % steps.length);
        }, 850);

        const [result] = await Promise.all([
          task.execute(),
          delay(Math.max(900, task.minDurationMs ?? 1800)),
        ]);

        if (!mounted) return;
        clearTransactionProcessingTask(taskId!);
        navigation.replace(result.nextScreen, result.nextParams ?? {});
      } catch (error: any) {
        if (!mounted) return;
        setPhase('failed');
        setErrorText(extractApiErrorMessage(error, 'Transaction processing failed. Please try again.'));
      } finally {
        if (interval) clearInterval(interval);
        if (mounted) setBusy(false);
      }
    };

    run();

    return () => {
      mounted = false;
      if (interval) clearInterval(interval);
    };
  }, [navigation, steps.length, task, taskId]);

  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  const pulseOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] });
  const rotateSpin = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const title =
    phase === 'failed'
      ? 'Processing Failed'
      : phase === 'missing'
        ? 'Session Expired'
        : task?.title ?? 'Processing Transaction';
  const subtitle =
    phase === 'processing'
      ? task?.subtitle ?? 'NyZen is securing your transaction before moving you to the final result.'
      : errorText;

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar
        title="Processing"
        subtitle="Please wait"
        onBack={() => (busy ? undefined : navigation.canGoBack() ? navigation.goBack() : undefined)}
      />
      <View style={styles.content}>
        <View style={styles.backdropGlowPrimary} />
        <View style={styles.backdropGlowSecondary} />

        <LinearGradient
          colors={phase === 'processing' ? gradients.brand : gradients.brandSoft}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroTopRow}>
            <View style={styles.securePill}>
              <Ionicons name="shield-checkmark-outline" size={14} color={colors.white} />
              <Text style={styles.securePillText}>NyZen Secure</Text>
            </View>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>
                {phase === 'processing' ? `${activeStep + 1}/${steps.length}` : 'Issue'}
              </Text>
            </View>
          </View>

          <View style={styles.heroCenter}>
            <AnimatedView
              style={[
                styles.orbOuter,
                {
                  opacity: pulseOpacity,
                  transform: [{ scale: pulseScale }, { rotate: rotateSpin }],
                },
              ]}
            />
            <AnimatedView
              style={[
                styles.orbRing,
                {
                  transform: [{ rotate: rotateSpin }],
                },
              ]}
            />
            <View style={[styles.orbInner, { backgroundColor: task?.accent ?? colors.primaryLight }]}>
              <Ionicons
                name={phase === 'processing' ? 'sparkles-outline' : 'alert-circle-outline'}
                size={24}
                color={colors.white}
              />
            </View>
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <View style={styles.progressRow}>
            {steps.map((step, index) => {
              const isDone = phase === 'processing' ? index < activeStep : false;
              const isActive = phase === 'processing' ? index === activeStep : false;
              return (
                <View
                  key={`${step}-progress-${index}`}
                  style={[
                    styles.progressSegment,
                    isDone && styles.progressSegmentDone,
                    isActive && styles.progressSegmentActive,
                  ]}
                />
              );
            })}
          </View>
        </LinearGradient>

        <Card style={styles.stepCard}>
          <View style={styles.stepCardHeader}>
            <Text style={styles.stepCardTitle}>
              {phase === 'processing' ? 'Transaction Steps' : 'Processing Status'}
            </Text>
            {phase === 'processing' ? (
              <Text style={styles.stepCardMeta}>Live workflow</Text>
            ) : null}
          </View>
          {steps.map((step, index) => {
            const isDone = phase === 'processing' ? index < activeStep : false;
            const isActive = phase === 'processing' ? index === activeStep : false;
            return (
              <View key={`${step}-${index}`} style={styles.stepRow}>
                <View style={[styles.stepDot, isDone && styles.stepDotDone, isActive && styles.stepDotActive]}>
                  {isDone ? <Ionicons name="checkmark" size={10} color={colors.white} /> : null}
                </View>
                <View style={styles.stepCopy}>
                  <Text style={[styles.stepText, isActive && styles.stepTextActive]}>{step}</Text>
                  <Text style={styles.stepStatusText}>
                    {phase !== 'processing'
                      ? 'Not completed'
                      : isDone
                        ? 'Completed'
                        : isActive
                          ? 'In progress'
                          : 'Queued'}
                  </Text>
                </View>
              </View>
            );
          })}
        </Card>

        {phase !== 'processing' ? (
          <View style={styles.actionRow}>
            <Button
              label="Back"
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('DashboardScreen'))}
            />
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;
type ThemeShadows = typeof import('../../../components/ui/theme').lightShadows;

const createStyles = (colors: ThemeColors, isDark: boolean, shadows: ThemeShadows) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
      paddingBottom: spacing.xxl,
    },
    backdropGlowPrimary: {
      position: 'absolute',
      top: '16%',
      left: -40,
      width: 180,
      height: 180,
      borderRadius: 90,
      backgroundColor: isDark ? 'rgba(142,68,255,0.12)' : 'rgba(106,56,194,0.1)',
    },
    backdropGlowSecondary: {
      position: 'absolute',
      bottom: '18%',
      right: -46,
      width: 160,
      height: 160,
      borderRadius: 80,
      backgroundColor: isDark ? 'rgba(74,99,214,0.1)' : 'rgba(166,107,255,0.08)',
    },
    heroCard: {
      width: '100%',
      maxWidth: 360,
      borderRadius: 28,
      padding: spacing.l,
      marginBottom: spacing.m,
      ...shadows.lift,
    },
    heroTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.m,
    },
    securePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
    },
    securePillText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    countPill: {
      paddingHorizontal: spacing.s,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(16,24,40,0.18)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    countPillText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      color: colors.white,
    },
    heroCenter: {
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
      minHeight: 132,
    },
    orbOuter: {
      position: 'absolute',
      width: 140,
      height: 140,
      borderRadius: 70,
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.1)',
    },
    orbRing: {
      position: 'absolute',
      width: 104,
      height: 104,
      borderRadius: 52,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.24)',
      borderStyle: 'dashed',
    },
    orbInner: {
      width: 78,
      height: 78,
      borderRadius: 39,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.18,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 10 },
      elevation: 8,
    },
    orbText: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.white,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.white,
      marginBottom: spacing.s,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: 'rgba(255,255,255,0.88)',
      textAlign: 'center',
      lineHeight: 20,
      marginBottom: spacing.l,
      maxWidth: 300,
      alignSelf: 'center',
    },
    progressRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    progressSegment: {
      flex: 1,
      height: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    progressSegmentDone: {
      backgroundColor: 'rgba(255,255,255,0.88)',
    },
    progressSegmentActive: {
      backgroundColor: colors.white,
    },
    stepCard: {
      width: '100%',
      maxWidth: 360,
      borderRadius: 22,
    },
    stepCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.s,
    },
    stepCardTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.text,
    },
    stepCardMeta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingVertical: spacing.s,
    },
    stepDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: isDark ? colors.border : colors.borderLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    stepDotDone: {
      backgroundColor: colors.success,
    },
    stepDotActive: {
      backgroundColor: colors.primary,
    },
    stepCopy: {
      flex: 1,
    },
    stepText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
    },
    stepTextActive: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepStatusText: {
      marginTop: 2,
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    actionRow: {
      width: '100%',
      maxWidth: 360,
      marginTop: spacing.l,
    },
  });
