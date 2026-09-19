import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, BackHandler, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { Screen, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';
import { VirtualCardView } from '../../user/virtual-cards/components/VirtualCardView';
import { AuthButton } from './AuthButton';
import { SignupProgress } from './SignupStep';

const AnimatedView = Animated.View as unknown as React.ComponentType<any>;

type Welcome = {
  firstName?: string;
  fullName?: string;
  kycRequired?: boolean;
};

type NextStep = { icon: AppIconName; title: string; body: string; state: 'done' | 'now' | 'later' };

/** The end of sign-up: their name on a NyZen card, and what to do next. */
export function RegisterSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { session, updateStage } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const rise = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;

  const welcome = ((route.params ?? {}) as { welcome?: Welcome }).welcome ?? {};
  const user = (session?.user ?? {}) as Record<string, any>;
  const firstName = welcome.firstName || String(user.firstname ?? user.first_name ?? '').trim();
  const fullName = welcome.fullName || String(user.name ?? '').trim() || firstName;
  const kycRequired = welcome.kycRequired !== false;

  const cardWidth = Math.min(width - 2 * (spacing.l - 4) - 24, 320);
  const cardHeight = Math.round(cardWidth / 1.586);

  useEffect(() => {
    Animated.sequence([
      Animated.spring(rise, { toValue: 1, useNativeDriver: true, friction: 6, tension: 40 }),
      Animated.timing(fade, { toValue: 1, duration: 360, useNativeDriver: true }),
    ]).start();
  }, [fade, rise]);

  const enterApp = () => void updateStage('ready');

  // Back from here means "later", but only while this page is the one on screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        void updateStage('ready');
        return true;
      });
      return () => sub.remove();
    }, [updateStage]),
  );

  const steps: NextStep[] = [
    { icon: 'check', title: 'Account opened', body: 'Your email, phone and PIN are set', state: 'done' },
    ...(kycRequired
      ? [
          {
            icon: 'shieldCheck' as AppIconName,
            title: 'Verify your identity',
            body: 'Photo ID and a quick selfie, about 2 minutes',
            state: 'now' as const,
          },
        ]
      : []),
    {
      icon: 'card',
      title: 'Get your NyZen card',
      body: 'A virtual Visa or Mastercard, ready in minutes',
      state: kycRequired ? 'later' : 'now',
    },
    { icon: 'addMoney', title: 'Add money', body: 'From a card, bank or crypto wallet', state: 'later' },
  ];

  return (
    <Screen scroll contentStyle={styles.content} authTop={<SignupProgress step="done" />}>
      <AnimatedView
        style={[
          styles.cardWrap,
          {
            opacity: rise,
            transform: [
              { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
              { rotate: rise.interpolate({ inputRange: [0, 1], outputRange: ['-10deg', '-4deg'] }) },
            ],
          },
        ]}
      >
        <View style={styles.glow} />
        <VirtualCardView
          holderName={fullName.toUpperCase() || 'NYZEN MEMBER'}
          last4="••••"
          balance=""
          validFrom=""
          validThru="••/••"
          width={cardWidth}
          height={cardHeight}
          palette="nebula"
          brand="visa"
        />
      </AnimatedView>

      <AnimatedView style={{ opacity: fade }}>
        <Text style={styles.title}>{firstName ? `Welcome to NyZen, ${firstName}!` : 'Welcome to NyZen!'}</Text>
        <Text style={styles.subtitle}>
          {kycRequired
            ? 'Your account is open. Verify your identity to get your card and move money without limits.'
            : 'Your account is open and ready to use.'}
        </Text>

        <View style={styles.steps}>
          {steps.map((step, index) => (
            <View key={step.title} style={[styles.step, index > 0 && styles.stepBorder]}>
              <View
                style={[
                  styles.stepIcon,
                  step.state === 'done' && styles.stepDone,
                  step.state === 'now' && styles.stepNow,
                ]}
              >
                <AppIcon
                  name={step.icon}
                  size={17}
                  color={step.state === 'later' ? colors.muted : '#FFFFFF'}
                  weight={step.state === 'done' ? 'bold' : 'regular'}
                />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.stepTitle, step.state === 'later' && styles.stepTitleLater]}>{step.title}</Text>
                <Text style={styles.stepBody}>{step.body}</Text>
              </View>
              {step.state === 'now' ? <Text style={styles.nowTag}>Next</Text> : null}
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {kycRequired ? (
            <>
              <AuthButton
                label="Verify my identity"
                icon="shieldCheck"
                onPress={() => navigation.navigate('KycScreen')}
              />
              <AuthButton label="I'll do it later" variant="glass" onPress={enterApp} />
            </>
          ) : (
            <AuthButton label="Start using NyZen" onPress={enterApp} />
          )}
        </View>
      </AnimatedView>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    content: {
      paddingBottom: spacing.l,
    },
    cardWrap: {
      marginTop: spacing.l,
      marginBottom: spacing.l,
      alignItems: 'center',
      justifyContent: 'center',
    },
    glow: {
      position: 'absolute',
      width: '90%',
      height: '80%',
      borderRadius: 60,
      backgroundColor: 'rgba(47,211,181,0.22)',
      transform: [{ scaleX: 1.1 }],
    },
    title: {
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
    steps: {
      marginTop: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: 'rgba(255,255,255,0.04)',
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.m - 2,
      paddingVertical: spacing.s + 6,
    },
    stepBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    stepIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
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
    stepTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepTitleLater: {
      color: colors.body,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    nowTag: {
      overflow: 'hidden',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
      backgroundColor: colors.primarySoft,
    },
    actions: {
      marginTop: spacing.l,
      gap: spacing.s + 4,
    },
  });
