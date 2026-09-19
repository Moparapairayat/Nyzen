import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { Screen, fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { SIGNUP_SECTIONS, type SignupStepKey, progressMemory, stepFills, stepSection } from './signupFlow';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

/** Four bars, one per stage of sign-up, that grow as the person moves on. */
export function SignupProgress({ step }: { step: SignupStepKey }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const target = useMemo(() => stepFills(step), [step]);
  // The first step always grows from empty, even after an earlier try.
  const start = step === 'country' ? [0, 0, 0, 0] : progressMemory.get();
  const values = useRef(start.map((fill) => new Animated.Value(fill))).current;

  useEffect(() => {
    Animated.parallel(
      values.map((value, index) =>
        Animated.timing(value, { toValue: target[index], duration: 520, delay: 120, useNativeDriver: false }),
      ),
    ).start();
  }, [target, values]);

  // Whichever step is on screen is where the next one grows from, going forward or back.
  useFocusEffect(
    useCallback(() => {
      progressMemory.set(target);
    }, [target]),
  );

  return (
    <View
      style={styles.bars}
      accessibilityRole="progressbar"
      accessibilityLabel={`Sign-up progress: ${SIGNUP_SECTIONS[stepSection(step)]}`}
    >
      {values.map((value, index) => (
        <View key={SIGNUP_SECTIONS[index]} style={styles.track}>
          <AnimatedView
            style={[styles.fill, { width: value.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
          />
        </View>
      ))}
    </View>
  );
}

type SignupStepProps = {
  step: SignupStepKey;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  /** Pinned under the content, right above the keyboard. */
  footer?: React.ReactNode;
};

/** One sign-up question per screen: progress, a big title, the field, and one way on. */
export function SignupStep({ step, title, subtitle, children, footer }: SignupStepProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Screen scroll={false} contentStyle={styles.body} authTop={<SignupProgress step={step} />}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.eyebrow}>{SIGNUP_SECTIONS[stepSection(step)]}</Text>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        <View style={styles.content}>{children}</View>
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Screen>
  );
}

/** "Why we ask": a short reason next to a question people may hesitate over. */
export function SignupWhy({ icon = 'shieldCheck', children }: { icon?: AppIconName; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.why}>
      <AppIcon name={icon} size={16} color={colors.primaryLight} />
      <Text style={styles.whyText}>{children}</Text>
    </View>
  );
}

type SignupCheckProps = {
  checked: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
};

/** A tick box with its label; the whole row toggles. */
export function SignupCheck({ checked, onToggle, children }: SignupCheckProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={4}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? <AppIcon name="check" size={14} color="#FFFFFF" weight="bold" /> : null}
      </View>
      <Text style={styles.checkText}>{children}</Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    pressed: {
      opacity: 0.75,
    },
    bars: {
      flexDirection: 'row',
      gap: 6,
    },
    track: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      overflow: 'hidden',
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    fill: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.primaryLight,
    },
    body: {
      paddingTop: 0,
      paddingBottom: spacing.m,
    },
    scroll: {
      flexGrow: 1,
      paddingTop: spacing.l,
      paddingBottom: spacing.l,
    },
    eyebrow: {
      fontSize: 12,
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
    title: {
      marginTop: spacing.s,
      fontSize: 28,
      lineHeight: 34,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    subtitle: {
      marginTop: spacing.s,
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    content: {
      marginTop: spacing.l,
    },
    footer: {
      paddingTop: spacing.s,
    },
    why: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    whyText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    box: {
      width: 24,
      height: 24,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: 'rgba(255,255,255,0.04)',
    },
    boxOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    checkText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
  });
