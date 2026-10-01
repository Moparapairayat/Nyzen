import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { AppIcon } from '../../ui/AppIcon';
import { fonts, radius, spacing } from '../../ui';
import { useTheme } from '../../lib/hooks/useTheme';
import { useAuth } from '../providers/AuthProvider';
import { homeApi } from '../../features/home/api';
import { kycStatusOf } from '../../features/home/homeData';

type ThemeColors = typeof import('../../ui/theme').lightColors;

/**
 * Sending, paying and cashing out need a verified identity (the server holds to it too). Someone
 * not verified yet meets this at the start of the flow, not after typing an amount and a PIN.
 * While the status is still loading the flow opens as usual; the server has the last word.
 */
export function RequireVerified({ children }: { children?: React.ReactNode }) {
  const { session } = useAuth();
  const sessionUserId = String(session?.user?.id ?? 'guest');
  const { data } = useQuery({
    queryKey: ['dashboard', sessionUserId],
    queryFn: () => homeApi.getDashboard(),
    staleTime: 30_000,
  });

  const raw = (data as any)?.user?.kv ?? (session?.user as any)?.kv;
  const known = raw !== null && raw !== undefined && String(raw).trim() !== '';
  const status = kycStatusOf(known ? Number(raw) : 0);

  if (!known || status === 'approved') return <>{children}</>;
  return <VerifyFirst status={status} />;
}

function VerifyFirst({ status }: { status: ReturnType<typeof kycStatusOf> }) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const copy =
    status === 'pending'
      ? {
          icon: 'clock' as const,
          title: 'We’re checking your ID',
          body: 'It usually takes a few minutes. You can send and pay as soon as it’s approved, and we’ll let you know.',
          action: 'See status',
        }
      : status === 'rejected'
        ? {
            icon: 'shieldCheck' as const,
            title: 'Your ID needs another go',
            body: 'Verify your identity again to send and pay. Good light and a clear photo usually do it.',
            action: 'Try again',
          }
        : {
            icon: 'shieldCheck' as const,
            title: 'Verify your identity first',
            body: 'To keep everyone’s money safe, sending and paying need a verified ID. It takes about 2 minutes. Adding and receiving money work already.',
            action: status === 'started' ? 'Continue verifying' : 'Verify now',
          };
  const waiting = status === 'pending';

  return (
    <SafeAreaView style={styles.screen}>
      <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
        <AppIcon name="arrowLeft" size={22} color={colors.text} />
      </Pressable>
      <View style={styles.body}>
        <View style={[styles.tile, waiting && styles.tileWaiting]}>
          <AppIcon name={copy.icon} size={30} color={waiting ? colors.warning : colors.primary} />
        </View>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.text}>{copy.body}</Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={() => navigation.replace('KycScreen')}
          style={({ pressed }) => [styles.button, waiting && styles.buttonQuiet, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, waiting && styles.buttonTextQuiet]}>{copy.action}</Text>
        </Pressable>
        <Pressable onPress={() => navigation.goBack()} style={({ pressed }) => [styles.later, pressed && styles.pressed]} accessibilityRole="button">
          <Text style={styles.laterText}>Not now</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    back: {
      marginTop: spacing.s,
      marginLeft: spacing.m,
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.l,
    },
    tile: {
      width: 64,
      height: 64,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    tileWaiting: {
      backgroundColor: 'rgba(245,166,35,0.12)',
    },
    title: {
      marginTop: spacing.l,
      fontFamily: fonts.bold,
      fontSize: 26,
      lineHeight: 32,
      color: colors.text,
    },
    text: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 22,
      color: colors.body,
    },
    actions: {
      paddingHorizontal: spacing.l,
      paddingBottom: spacing.l,
      gap: spacing.s,
    },
    button: {
      height: 52,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    buttonQuiet: {
      backgroundColor: colors.surfaceAlt,
    },
    buttonText: {
      fontFamily: fonts.bold,
      fontSize: 15.5,
      color: colors.white,
    },
    buttonTextQuiet: {
      color: colors.text,
    },
    later: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    laterText: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.muted,
    },
    pressed: {
      opacity: 0.85,
    },
  });
