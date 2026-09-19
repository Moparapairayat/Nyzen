import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { Screen, fonts, radius, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { AuthTheme, useTheme } from '../../../hooks/useTheme';
import { userService } from '../../../services/ui/user';
import { AuthButton } from './AuthButton';
import { readKycResult } from './kycStatus';

const STEPS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'card', title: 'A photo of your ID', body: 'Passport, national ID card or driving licence' },
  { icon: 'camera', title: 'A quick selfie', body: 'We match it to the photo on your ID' },
  { icon: 'clock', title: 'We check it', body: 'Usually within a few minutes' },
];

const TIPS = [
  'Find good light and a plain background',
  'Keep the whole ID in the frame, with no glare',
  'Take off glasses, hats or anything covering your face',
];

/** "Verify your identity": what the check involves, before the camera opens. */
export function KycScreen() {
  // Identity checks always wear the dark jade, wherever they're opened from.
  return (
    <AuthTheme>
      <KycIntro />
    </AuthTheme>
  );
}

function KycIntro() {
  const navigation = useNavigation<any>();
  const { updateStage } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [loading, setLoading] = useState(true);
  const [stoppedBefore, setStoppedBefore] = useState(false);
  const canGoBack = navigation.canGoBack();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = readKycResult(await userService.getDiditKycSessionStatus());
        if (!active) return;
        // Already sent, decided or turned down: the status page says what's next.
        if (['APPROVED', 'PENDING_REVIEW', 'REJECTED', 'FAILED'].includes(result.status)) {
          navigation.replace('KycSuccessScreen', { didit: { ...result, sessionId: null } });
          return;
        }
        setStoppedBefore(result.status === 'CANCELED');
      } catch {
        // No status yet is the same as not started.
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [navigation]);

  const start = () => navigation.replace('KycDiditSessionScreen', { forceNew: stoppedBefore });

  if (loading) {
    return (
      <Screen scroll={false} contentStyle={styles.center}>
        <ActivityIndicator color={colors.primaryLight} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} contentStyle={styles.body}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.halo}>
            <LinearGradient
              colors={['#14B8A0', '#007A6C']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.badge}
            >
              <AppIcon name="shieldCheck" size={40} color="#FFFFFF" />
            </LinearGradient>
          </View>
          <Text style={styles.title}>Verify your identity</Text>
          <Text style={styles.subtitle}>
            It takes about 2 minutes. Once you're verified you can get your card, send money and use higher limits.
          </Text>
          {stoppedBefore ? (
            <Text style={styles.stopped}>You stopped part way last time. You can start again now.</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          {STEPS.map((step, index) => (
            <View key={step.title} style={[styles.step, index > 0 && styles.stepBorder]}>
              <View style={styles.stepIcon}>
                <AppIcon name={step.icon} size={18} color={colors.primaryLight} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.stepTitle}>
                  {index + 1}. {step.title}
                </Text>
                <Text style={styles.stepBody}>{step.body}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.label}>Before you start</Text>
        <View style={styles.tips}>
          {TIPS.map((tip) => (
            <View key={tip} style={styles.tip}>
              <AppIcon name="check" size={14} color={colors.primaryLight} weight="bold" />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>

        <View style={styles.privacy}>
          <AppIcon name="lock" size={14} color={colors.muted} />
          <Text style={styles.privacyText}>
            Your documents are encrypted and checked by Didit, our verification partner. We never use them for
            marketing.
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <AuthButton label="Start verification" icon="shieldCheck" onPress={start} />
        {canGoBack ? null : (
          <AuthButton label="Maybe later" variant="glass" onPress={() => void updateStage('ready')} />
        )}
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      paddingTop: 0,
      paddingBottom: spacing.m,
    },
    scroll: {
      paddingTop: spacing.m,
      paddingBottom: spacing.l,
    },
    hero: {
      alignItems: 'center',
    },
    halo: {
      width: 124,
      height: 124,
      borderRadius: 62,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(47,211,181,0.14)',
    },
    badge: {
      width: 88,
      height: 88,
      borderRadius: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 28,
      lineHeight: 34,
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
    stopped: {
      marginTop: spacing.s,
      textAlign: 'center',
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.warning,
    },
    card: {
      marginTop: spacing.l,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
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
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    stepTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    stepBody: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    label: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    tips: {
      gap: spacing.s,
      padding: spacing.m - 2,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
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
    privacy: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      paddingHorizontal: 2,
    },
    privacyText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    footer: {
      gap: spacing.s + 4,
      paddingTop: spacing.s,
    },
  });
