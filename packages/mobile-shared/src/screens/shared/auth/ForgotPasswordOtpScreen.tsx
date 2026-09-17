import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';

type Params = {
  email: string;
  resetId: string;
  resendInSeconds?: number;
  expiresInSeconds?: number;
  devCode?: string;
};

function getErrorMessage(error: unknown, fallback = 'OTP verification failed. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function ForgotPasswordOtpScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { email, resetId, resendInSeconds, expiresInSeconds, devCode } = (route.params ?? {}) as Params;

  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(resendInSeconds ?? 0);
  const [expiresSeconds, setExpiresSeconds] = useState(expiresInSeconds ?? 0);
  const [devOtp, setDevOtp] = useState(devCode ?? '');

  const handleOtpChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6);
    setOtp(cleaned);
  };

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    if (expiresSeconds <= 0) return;
    const timer = setInterval(() => {
      setExpiresSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresSeconds]);

  const expiresLabel =
    expiresSeconds > 0
      ? `Session expires in ${Math.floor(expiresSeconds / 60)}:${String(expiresSeconds % 60).padStart(2, '0')}`
      : 'Session expired. Please resend code.';

  const handleVerify = async () => {
    setError('');
    if (!resetId) {
      setError('Reset session missing. Please restart password reset.');
      return;
    }
    if (otp.length !== 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (expiresInSeconds && expiresSeconds <= 0) {
      setError('Reset session expired. Please resend code.');
      return;
    }

    setIsVerifying(true);
    try {
      const response = await authService.verifyPasswordReset({
        reset_id: resetId,
        email,
        code: otp.trim(),
      });
      const token = response.data?.reset_token;
      if (!token) throw new Error('Invalid reset verify response');
      navigation.navigate('ResetPasswordScreen', {
        email,
        resetToken: token,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    setError('');
    if (!resetId) {
      setError('Reset session missing. Please restart password reset.');
      return;
    }
    setIsResending(true);
    try {
      const response = await authService.startPasswordReset({
        email,
        reset_id: resetId,
      });
      const data = response.data;
      setResendSeconds(data?.resend_in_seconds ?? 30);
      setExpiresSeconds(data?.expires_in_seconds ?? 0);
      setDevOtp(data?.dev_code ?? '');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to resend code. Please try again.'));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Verify Reset Code"
        subtitle={`Enter OTP sent to ${email}`}
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Email verification</Text>
            <Text style={styles.cardSubtitle}>
              Enter the 6-digit code to continue password reset.
            </Text>
          </View>
        <View style={styles.cardBadge}>
          <Ionicons name="mail-open-outline" size={16} color={colors.primary} />
        </View>
        </View>

        <OtpCodeInput label="Reset Code" value={otp} onChange={handleOtpChange} autoFocus />

        <Text style={styles.expiresText}>{expiresLabel}</Text>

        {devOtp ? (
          <View style={styles.devBox}>
            <Text style={styles.devTitle}>Dev OTP code</Text>
            <Text style={styles.devText}>{devOtp}</Text>
          </View>
        ) : null}

        <Pressable
          style={styles.resendRow}
          disabled={isResending || resendSeconds > 0}
          onPress={handleResend}
        >
          <Text style={styles.resendHint}>Did not receive?</Text>
          <Text style={[styles.resendLink, (isResending || resendSeconds > 0) && styles.resendLinkDisabled]}>
            {isResending ? 'Resending...' : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}
          </Text>
        </Pressable>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        label={isVerifying ? 'Verifying...' : 'Continue'}
        style={styles.primaryAction}
        onPress={handleVerify}
        disabled={isVerifying || otp.length !== 6}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingTop: spacing.l,
    },
    cardHeader: {
      position: 'relative',
      paddingRight: 44,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.m,
      marginBottom: spacing.s,
    },
    cardBadge: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardSubtitle: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    expiresText: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    resendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    resendHint: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    resendLink: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    resendLinkDisabled: {
      color: colors.muted,
    },
    devBox: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      padding: spacing.s,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.primarySoft,
    },
    devTitle: {
      fontSize: 11,
      lineHeight: 15,
      fontFamily: fonts.bold,
      color: colors.primaryDark,
      marginBottom: 4,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    devText: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    primaryAction: {
      width: '100%',
      marginTop: spacing.s,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
