import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Button, Card, Screen, fonts, spacing } from '../../../components/ui';
import { userImages } from '../../../media/userImages';
import { AuthHeader } from './AuthHeader';
import { useTheme } from '../../../hooks/useTheme';

type RegistrationSuccess = {
  title?: string;
  subtitle?: string;
  kyc_required?: boolean;
  next_steps?: string[];
  account?: {
    email?: string;
    username?: string | null;
    country_code?: string | null;
    wallet_currency?: string | null;
    created_at?: string | null;
  };
};

export function RegisterSuccessScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const confettiAnim = useRef(new Animated.Value(0)).current;
  const AnimatedView = Animated.View as unknown as React.ComponentType<any>;
  const AnimatedText = Animated.Text as unknown as React.ComponentType<any>;
  const registrationSuccess = ((route.params ?? {}) as { registrationSuccess?: RegistrationSuccess })
    .registrationSuccess;

  const title = String(registrationSuccess?.title ?? 'Account Created');
  const subtitle = String(registrationSuccess?.subtitle ?? 'Your account is ready to use.');
  const kycRequired = registrationSuccess?.kyc_required !== false;
  const nextSteps =
    Array.isArray(registrationSuccess?.next_steps) && registrationSuccess?.next_steps.length > 0
      ? registrationSuccess.next_steps.filter((entry) => String(entry ?? '').trim().length > 0)
      : [
          'Sign in to your new account',
          'Complete your profile details',
          'Enable biometric login for faster access',
        ];
  const account = registrationSuccess?.account;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(confettiAnim, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(confettiAnim, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [confettiAnim]);

  const confettiScale = confettiAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1.15],
  });

  const confettiRotate = confettiAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-6deg', '6deg'],
  });
  const confettiOpacity = confettiAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.75, 1],
  });
  const confettiRise = confettiAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [6, 0],
  });

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title={title}
        subtitle={subtitle}
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card style={styles.card}>
        <AnimatedView
          style={[
            styles.celebrate,
            { transform: [{ scale: confettiScale }, { rotate: confettiRotate }] },
          ]}
        >
          <Text style={styles.congratsEmoji}>{'\u{1F389}'}</Text>
        </AnimatedView>
        <AnimatedText
          style={[
            styles.congratsText,
            {
              opacity: confettiOpacity,
              transform: [{ translateY: confettiRise }],
            },
          ]}
        >
          Congratulations
        </AnimatedText>
        <Text style={styles.subtitle}>You can now sign in with your new credentials.</Text>
        <Text style={styles.kycHint}>
          {kycRequired ? 'Complete KYC to unlock all features.' : 'Your account setup is complete.'}
        </Text>
        {account?.email ? (
          <View style={styles.accountInfoWrap}>
            <Text style={styles.accountInfoLabel}>Email</Text>
            <Text style={styles.accountInfoValue}>{account.email}</Text>
            {account.username ? (
              <>
                <Text style={styles.accountInfoLabel}>Username</Text>
                <Text style={styles.accountInfoValue}>@{account.username}</Text>
              </>
            ) : null}
            {(account.wallet_currency || account.country_code) ? (
              <Text style={styles.accountInfoMeta}>
                {[account.wallet_currency, account.country_code].filter(Boolean).join(' • ')}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.divider} />
        <View style={styles.nextSteps}>
          {nextSteps.map((step, index) => (
            <View key={`${index}-${step}`} style={styles.stepRow}>
              <View style={styles.stepDot} />
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Button
        label="Back to Sign in"
        onPress={() =>
          navigation.reset({
            index: 0,
            routes: [{ name: 'LoginScreen' }],
          })
        }
        style={styles.primaryAction}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
  content: {
    paddingTop: spacing.l,
  },
  card: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.l,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surfaceAlt,
  },
  celebrate: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: spacing.m,
  },
  congratsEmoji: {
    fontSize: 40,
    lineHeight: 54,
  },
  congratsText: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts.bold,
    color: colors.primary,
    marginBottom: spacing.s,
    letterSpacing: 0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: 'center',
  },
  kycHint: {
    marginTop: spacing.xs,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
    textAlign: 'center',
  },
  accountInfoWrap: {
    marginTop: spacing.s,
    width: '100%',
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 12,
    padding: spacing.s,
    backgroundColor: colors.surface,
    gap: spacing.xxs,
  },
  accountInfoLabel: {
    fontSize: 11,
    lineHeight: 14,
    color: colors.muted,
    fontFamily: fonts.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  accountInfoValue: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
    fontFamily: fonts.regular,
  },
  accountInfoMeta: {
    marginTop: spacing.xs,
    fontSize: 11,
    lineHeight: 14,
    color: colors.body,
    fontFamily: fonts.regular,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: colors.borderLight,
    marginTop: spacing.m,
    marginBottom: spacing.m,
  },
  nextSteps: {
    width: '100%',
    gap: spacing.s,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
  },
  stepDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  stepText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  primaryAction: {
    width: '100%',
    marginTop: spacing.l,
  },
  });
