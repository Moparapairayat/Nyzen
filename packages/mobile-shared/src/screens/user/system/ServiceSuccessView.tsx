import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { ActionButton, DetailCard, ProviderMark, ReceiptActions, fonts, radius, spacing } from '../../../components/ui';
import type { DetailRow } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { haptics } from '../../../services/haptics';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Step = { label: string; description: string; state: 'done' | 'active' | 'todo' };

function readTimeline(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => {
      const state = String(item?.state ?? '').toLowerCase();
      return {
        label: String(item?.label ?? '').trim() || 'Update',
        description: String(item?.description ?? '').trim(),
        state: state === 'done' ? 'done' : state === 'active' ? 'active' : 'todo',
      };
    });
}

type Props = {
  /** Whether the provider has already confirmed it, rather than just received it. */
  done: boolean;
  doneTitle: string;
  sentTitle: string;
  sentIcon: AppIconName;
  amount: string;
  mark: { name: string; color?: string; logo?: string | null };
  /** Beside the mark: who or what it went to. */
  to: string;
  /** Under the amount while it's still on its way. */
  pendingNote: string;
  timeline?: unknown;
  rows: DetailRow[];
  receipt: ReturnType<typeof import('../../../components/ui').buildSuccessDetails>;
  receiptTitle: string;
  filePrefix: string;
  reference: string;
  again: { label: string; screen: string };
  /** A way to follow the payment from here, e.g. a transfer tracker. */
  track?: { label: string; screen: string; params?: Record<string, unknown> };
  /** Queries to refresh, e.g. a list of saved recipients that now includes this one. */
  refresh?: unknown[][];
};

/** A finished money service: the result, where it stands, the details, and a receipt to share. */
export function ServiceSuccessView({
  done,
  doneTitle,
  sentTitle,
  sentIcon,
  amount,
  mark,
  to,
  pendingNote,
  timeline,
  rows,
  receipt,
  receiptTitle,
  filePrefix,
  reference,
  again,
  track,
  refresh,
}: Props) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const appear = useRef(new Animated.Value(0)).current;
  const queryClient = useQueryClient();
  const steps = readTimeline(timeline);

  useEffect(() => {
    refresh?.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
    haptics.success();
    Animated.spring(appear, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
    // Once, when the result first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goHome = useCallback(() => navigation.reset({ index: 0, routes: [{ name: 'DashboardScreen' }] }), [navigation]);

  // Back leaves the finished payment for Home, not the review it came from.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => sub.remove();
    }, [goHome]),
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <AnimatedView
            style={[
              styles.badge,
              done ? styles.badgeDone : styles.badgeSent,
              {
                opacity: appear,
                transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
              },
            ]}
          >
            <AppIcon name={done ? 'check' : sentIcon} size={32} color="#FFFFFF" weight="bold" />
          </AnimatedView>
          <Text style={styles.title}>{done ? doneTitle : sentTitle}</Text>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {amount}
          </Text>
          <View style={styles.to}>
            <ProviderMark name={mark.name} color={mark.color || undefined} imageUrl={mark.logo} size={28} />
            <Text style={styles.toText} numberOfLines={1}>
              {to}
            </Text>
          </View>
          {!done ? <Text style={styles.sub}>{pendingNote}</Text> : null}
        </View>

        {steps.length ? (
          <View style={styles.card}>
            {steps.map((step, index) => (
              <View key={`${step.label}-${index}`} style={styles.step}>
                <View style={styles.stepRail}>
                  <View
                    style={[
                      styles.stepDot,
                      step.state === 'done' && styles.stepDone,
                      step.state === 'active' && styles.stepActive,
                    ]}
                  >
                    {step.state === 'done' ? <AppIcon name="check" size={11} color="#FFFFFF" weight="bold" /> : null}
                  </View>
                  {index < steps.length - 1 ? (
                    <View style={[styles.stepLine, step.state === 'done' && styles.stepLineDone]} />
                  ) : null}
                </View>
                <View style={styles.stepText}>
                  <Text style={[styles.stepLabel, step.state === 'todo' && styles.stepLabelTodo]}>{step.label}</Text>
                  {step.state !== 'todo' && step.description ? (
                    <Text style={styles.stepBody}>{step.description}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <DetailCard style={styles.details} rows={rows} />

        <ReceiptActions
          details={receipt}
          receiptTitle={receiptTitle}
          filePrefix={filePrefix}
          transactionReference={reference}
          renderTrigger={({ share, busy }) => (
            <Pressable
              style={({ pressed }) => [styles.share, pressed && styles.pressed]}
              onPress={share}
              disabled={busy}
              accessibilityRole="button"
            >
              <AppIcon name="share" size={18} color={colors.primary} />
              <Text style={styles.shareText}>{busy ? 'Preparing receipt…' : 'Share receipt'}</Text>
            </Pressable>
          )}
        />
      </ScrollView>

      <View style={styles.footer}>
        {track ? (
          <Pressable
            style={({ pressed }) => [styles.track, pressed && styles.pressed]}
            onPress={() => navigation.navigate(track.screen, track.params)}
            accessibilityRole="button"
          >
            <AppIcon name="history" size={18} color={colors.text} />
            <Text style={styles.trackText}>{track.label}</Text>
          </Pressable>
        ) : null}
        <ActionButton label="Done" onPress={goHome} />
        <Pressable
          style={styles.again}
          onPress={() => navigation.reset({ index: 1, routes: [{ name: 'DashboardScreen' }, { name: again.screen }] })}
          accessibilityRole="button"
        >
          <Text style={styles.againText}>{again.label}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.l,
    },
    pressed: {
      opacity: 0.85,
    },
    hero: {
      marginTop: spacing.xl,
      marginBottom: spacing.l,
      alignItems: 'center',
    },
    badge: {
      width: 72,
      height: 72,
      borderRadius: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeDone: {
      backgroundColor: colors.success,
    },
    badgeSent: {
      backgroundColor: colors.primary,
    },
    title: {
      marginTop: spacing.m,
      fontSize: 16,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    amount: {
      marginTop: 4,
      fontSize: 40,
      lineHeight: 48,
      fontFamily: fonts.bold,
      color: colors.text,
      letterSpacing: -0.5,
    },
    to: {
      marginTop: spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      maxWidth: '100%',
    },
    toText: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sub: {
      marginTop: spacing.s + 2,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    card: {
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      gap: spacing.s + 4,
    },
    stepRail: {
      width: 20,
      alignItems: 'center',
    },
    stepDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    stepDone: {
      backgroundColor: colors.success,
      borderColor: colors.success,
    },
    stepActive: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    stepLine: {
      flex: 1,
      width: 2,
      minHeight: 16,
      marginVertical: 2,
      backgroundColor: colors.borderLight,
    },
    stepLineDone: {
      backgroundColor: colors.success,
    },
    stepText: {
      flex: 1,
      paddingBottom: spacing.s + 4,
    },
    stepLabel: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepLabelTodo: {
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    details: {
      marginTop: spacing.m,
    },
    share: {
      marginTop: spacing.m,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: 25,
      backgroundColor: colors.primarySoft,
    },
    shareText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    footer: {
      paddingHorizontal: spacing.m,
      paddingTop: spacing.s,
      paddingBottom: spacing.m,
    },
    track: {
      marginBottom: spacing.s,
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: 25,
      borderWidth: 1.5,
      borderColor: colors.border,
    },
    trackText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    again: {
      alignSelf: 'center',
      marginTop: spacing.s + 4,
      paddingVertical: spacing.xs,
    },
    againText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
