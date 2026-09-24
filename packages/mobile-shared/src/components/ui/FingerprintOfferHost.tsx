import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon, type AppIconName } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../../hooks/useTheme';
import { haptics } from '../../services/haptics';
import { pinVault } from '../../services/pinVault';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

const BENEFITS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'lightning', title: 'One touch', body: 'No more typing your PIN for every payment.' },
  { icon: 'lock', title: 'Stays on your phone', body: 'Your PIN is locked in the phone’s secure storage.' },
  { icon: 'eyeOff', title: 'Private', body: 'Your fingerprint never leaves your phone or reaches NyZen.' },
];

type Phase = 'ask' | 'saving' | 'done' | 'failed';

/**
 * The "approve with your fingerprint?" offer, shown once after a typed PIN is accepted. It sits at
 * the app's root so it still appears when the screen that asked for the PIN has moved on.
 */
export function FingerprintOfferHost() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [pin, setPin] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('ask');
  const ripple = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(
    () =>
      pinVault.onOffer((offered) => {
        // Let the PIN sheet finish closing first.
        setTimeout(() => {
          setPhase('ask');
          setPin(offered);
        }, 700);
      }),
    [],
  );

  const visible = pin !== null;

  useEffect(() => {
    if (!visible) return undefined;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ripple, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ripple, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(300),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, pop, ripple]);

  const close = () => setPin(null);

  const notNow = () => {
    haptics.select();
    pinVault.decline();
    close();
  };

  const turnOn = async () => {
    if (!pin) return;
    setPhase('saving');
    const saved = await pinVault.save(pin);
    if (saved) {
      haptics.success();
      setPhase('done');
      setTimeout(close, 1300);
    } else {
      haptics.error();
      setPhase('failed');
    }
  };

  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });
  const done = phase === 'done';

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={notNow}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={phase === 'saving' ? undefined : notNow}
          accessibilityLabel="Not now"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
          <View style={styles.handle} />

          <View style={styles.badgeWrap}>
            {!done ? (
              <AnimatedView
                pointerEvents="none"
                style={[styles.ripple, { opacity: rippleOpacity, transform: [{ scale: rippleScale }] }]}
              />
            ) : null}
            <AnimatedView style={[styles.halo, done && styles.haloDone, { transform: [{ scale: pop }] }]}>
              <View style={[styles.badge, done && styles.badgeDone]}>
                <AppIcon name={done ? 'check' : 'fingerprint'} size={done ? 34 : 40} color="#FFFFFF" weight="bold" />
              </View>
            </AnimatedView>
          </View>

          <Text style={styles.title}>{done ? 'Fingerprint is on' : 'Pay faster with your fingerprint'}</Text>
          <Text style={styles.body}>
            {done
              ? 'Next time, just touch the sensor to approve.'
              : 'Approve payments with a touch instead of typing your PIN.'}
          </Text>

          {!done ? (
            <View style={styles.benefits}>
              {BENEFITS.map((item) => (
                <View key={item.title} style={styles.benefit}>
                  <View style={styles.benefitIcon}>
                    <AppIcon name={item.icon} size={16} color={colors.primary} weight="fill" />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.benefitTitle}>{item.title}</Text>
                    <Text style={styles.benefitBody}>{item.body}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {phase === 'failed' ? (
            <View style={styles.failed}>
              <AppIcon name="alertCircle" size={15} color={colors.danger} weight="fill" />
              <Text style={styles.failedText}>That didn’t work. Try again, or keep using your PIN.</Text>
            </View>
          ) : null}

          {!done ? (
            <>
              <Pressable
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                onPress={() => void turnOn()}
                disabled={phase === 'saving'}
                accessibilityRole="button"
              >
                {phase === 'saving' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <AppIcon name="fingerprint" size={20} color="#FFFFFF" />
                    <Text style={styles.primaryText}>{phase === 'failed' ? 'Try again' : 'Use fingerprint'}</Text>
                  </>
                )}
              </Pressable>
              <Pressable
                style={styles.secondary}
                onPress={notNow}
                disabled={phase === 'saving'}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>Not now</Text>
              </Pressable>
              <Text style={styles.footnote}>You can change this anytime in Security.</Text>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

type ThemeColors = typeof import('./theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: {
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
      alignItems: 'center',
    },
    handle: {
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    flex: {
      flex: 1,
    },
    badgeWrap: {
      marginTop: spacing.m,
      width: 120,
      height: 120,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ripple: {
      position: 'absolute',
      width: 88,
      height: 88,
      borderRadius: 44,
      borderWidth: 2,
      borderColor: colors.primary,
    },
    halo: {
      width: 108,
      height: 108,
      borderRadius: 54,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    haloDone: {
      backgroundColor: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8',
    },
    badge: {
      width: 80,
      height: 80,
      borderRadius: 40,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    badgeDone: {
      backgroundColor: colors.success,
    },
    title: {
      marginTop: spacing.s,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
      textAlign: 'center',
    },
    body: {
      marginTop: 4,
      paddingHorizontal: spacing.m,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    benefits: {
      marginTop: spacing.l,
      alignSelf: 'stretch',
      gap: spacing.m,
      padding: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    benefit: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    benefitIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    benefitTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    benefitBody: {
      marginTop: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    failed: {
      marginTop: spacing.m,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    failedText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    primary: {
      marginTop: spacing.l,
      alignSelf: 'stretch',
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.s,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    pressed: {
      opacity: 0.85,
    },
    primaryText: {
      fontSize: 16,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    secondary: {
      marginTop: spacing.xs,
      paddingVertical: spacing.s + 4,
      paddingHorizontal: spacing.l,
    },
    secondaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    footnote: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
