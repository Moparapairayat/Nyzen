import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../../../components/ui/AppIcon';
import { fonts, radius, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { AuthButton } from './AuthButton';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

/** A red note for a failed step. */
export function AuthError({ message }: { message?: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!message) return null;
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

/** A quiet informational note, e.g. what happens next. */
export function AuthNote({ icon = 'info', children }: { icon?: AppIconName; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.note}>
      <AppIcon name={icon} size={16} color={colors.primaryLight} />
      <Text style={styles.noteText}>{children}</Text>
    </View>
  );
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

type ResendCodeProps = {
  /** Seconds until another code may be sent. */
  waitSeconds: number;
  busy?: boolean;
  onResend: () => void;
  /** Seconds until the current code expires, when known. */
  expiresSeconds?: number;
};

/** "Didn't get it? Resend", with the wait and expiry countdowns. */
export function ResendCode({ waitSeconds, busy, onResend, expiresSeconds }: ResendCodeProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const waiting = waitSeconds > 0;
  return (
    <View style={styles.resendWrap}>
      {expiresSeconds && expiresSeconds > 0 ? <Text style={styles.expires}>Code expires in {clock(expiresSeconds)}</Text> : null}
      <View style={styles.resendRow}>
        <Text style={styles.resendHint}>Didn't get it?</Text>
        {busy ? (
          <ActivityIndicator size="small" color={colors.primaryLight} />
        ) : (
          <Pressable onPress={onResend} disabled={waiting} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.resendLink, waiting && styles.resendWaiting]}>{waiting ? `Resend in ${clock(waitSeconds)}` : 'Resend code'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Shows the code the server returns in test builds, so testers aren't stuck. */
export function DevCode({ code, label = 'Test code' }: { code?: string; label?: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!code) return null;
  return (
    <View style={styles.dev}>
      <AppIcon name="code" size={14} color={colors.primaryLight} />
      <Text style={styles.devText}>
        {label}: <Text style={styles.devCode}>{code}</Text>
      </Text>
    </View>
  );
}

/** A centred text link under the main button. */
export function AuthLink({ label, onPress, prefix }: { label: string; onPress: () => void; prefix?: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.linkRow}>
      {prefix ? <Text style={styles.linkPrefix}>{prefix}</Text> : null}
      <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
        <Text style={styles.link}>{label}</Text>
      </Pressable>
    </View>
  );
}

type AuthDoneProps = {
  title: string;
  body: string;
  action: string;
  onAction: () => void;
};

/** The end of a sign-in flow: a tick, what happened, and one way on. */
export function AuthDone({ title, body, action, onAction }: AuthDoneProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.done}>
      <View style={styles.doneHero}>
        <AuthSuccessMark />
        <Text style={styles.doneTitle}>{title}</Text>
        <Text style={styles.doneBody}>{body}</Text>
      </View>
      <AuthButton label={action} onPress={onAction} />
    </View>
  );
}

/** A tick in a glowing ring, for the end of a flow. */
export function AuthSuccessMark({ icon = 'check' }: { icon?: AppIconName }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.successHalo}>
      <View style={styles.successBadge}>
        <AppIcon name={icon} size={36} color="#FFFFFF" weight="bold" />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    error: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(248,113,113,0.12)',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    note: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    noteText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    resendWrap: {
      marginTop: spacing.s,
      alignItems: 'center',
      gap: 6,
    },
    expires: {
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    resendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    resendHint: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    resendLink: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
    resendWaiting: {
      color: colors.muted,
    },
    dev: {
      marginTop: spacing.m,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.s + 4,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.primarySoft,
    },
    devText: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    devCode: {
      fontFamily: fonts.bold,
      letterSpacing: 2,
      color: colors.text,
    },
    linkRow: {
      marginTop: spacing.l,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 6,
    },
    linkPrefix: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    link: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
    done: {
      flex: 1,
      justifyContent: 'space-between',
      paddingBottom: spacing.s,
    },
    doneHero: {
      marginTop: spacing.xxl,
      alignItems: 'center',
    },
    doneTitle: {
      marginTop: spacing.l,
      textAlign: 'center',
      fontSize: 26,
      lineHeight: 32,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    doneBody: {
      marginTop: spacing.s,
      paddingHorizontal: spacing.m,
      textAlign: 'center',
      fontSize: 15,
      lineHeight: 22,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    successHalo: {
      width: 112,
      height: 112,
      borderRadius: 56,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(52,211,153,0.14)',
    },
    successBadge: {
      width: 80,
      height: 80,
      borderRadius: 40,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
  });
