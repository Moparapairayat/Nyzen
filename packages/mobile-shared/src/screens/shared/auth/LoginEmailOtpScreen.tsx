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
  challengeId: string;
  email: string;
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

export function LoginEmailOtpScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { challengeId, email, resendInSeconds, expiresInSeconds, devCode } = (route.params ?? {}) as Params;

  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [remainingResend, setRemainingResend] = useState(resendInSeconds ?? 0);
  const [devOtp, setDevOtp] = useState(devCode ?? '');
  const [expiresSeconds, setExpiresSeconds] = useState(expiresInSeconds ?? 0);

  const handleOtpChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6);
    setOtp(cleaned);
  };

  useEffect(() => {
    if (remainingResend <= 0) return;
    const timer = setInterval(() => {
      setRemainingResend((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingResend]);

  useEffect(() => {
    if (expiresSeconds <= 0) return;
    const timer = setInterval(() => {
      setExpiresSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresSeconds]);

  const handleVerify = async () => {
    setError('');
    if (!challengeId) {
      setError('Login session missing. Please sign in again.');
      return;
    }
    if (!otp.trim()) {
      setError('Enter the OTP from your email.');
      return;
    }
    setIsVerifying(true);
    try {
      const response = await authService.verifyLoginEmailOtp({
        challenge_id: challengeId,
        code: otp.trim(),
      });
      const nextChallengeId = response.data?.challenge_id ?? challengeId;
      navigation.navigate('LoginSecurityPinScreen', {
        challengeId: nextChallengeId,
        email,
        expiresInSeconds: response.data?.expires_in_seconds ?? 0,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!challengeId) {
      setError('Login session missing. Please sign in again.');
      return;
    }
    setError('');
    setIsResending(true);
    try {
      const response = await authService.resendLoginEmailOtp({
        challenge_id: challengeId,
      });
      setRemainingResend(response.data?.resend_in_seconds ?? 30);
      setExpiresSeconds(response.data?.expires_in_seconds ?? 0);
      setDevOtp(response.data?.dev_code ?? '');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to resend OTP. Please try again.'));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Verify Email OTP"
        subtitle={`Enter the code sent to ${email}`}
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Email verification</Text>
            <Text style={styles.cardSubtitle}>
              Confirm your login by entering the 6-digit code from your email.
            </Text>
          </View>
        <View style={styles.cardBadge}>
          <Ionicons name="mail-open-outline" size={16} color={colors.primary} />
        </View>
        </View>

        <OtpCodeInput label="Email OTP" value={otp} onChange={handleOtpChange} autoFocus />

        {expiresSeconds > 0 ? (
          <Text style={styles.expiresText}>
            Session expires in {Math.floor(expiresSeconds / 60)}:
            {String(expiresSeconds % 60).padStart(2, '0')}
          </Text>
        ) : null}

        {devOtp ? (
          <View style={styles.devBox}>
            <Text style={styles.devTitle}>Dev OTP code</Text>
            <Text style={styles.devText}>{devOtp}</Text>
          </View>
        ) : null}

        <Pressable
          style={styles.resendRow}
          disabled={isResending || remainingResend > 0}
          onPress={handleResend}
        >
          <Text style={styles.resendHint}>Did not receive?</Text>
          <Text
            style={[
              styles.resendLink,
              (isResending || remainingResend > 0) && styles.resendLinkDisabled,
            ]}
          >
            {isResending
              ? 'Resending...'
              : remainingResend > 0
                ? `Resend in ${remainingResend}s`
                : 'Resend OTP'}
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
    expiresText: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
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
