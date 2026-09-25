import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { OtpCodeInput, Screen, spacing } from '../../../ui';
import { AuthHeader } from '../components/AuthHeader';
import { AuthButton } from '../components/AuthButton';
import { AuthError, DevCode, ResendCode } from '../components/AuthBits';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useTheme } from '../../../lib/hooks/useTheme';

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
      <AuthHeader title="Check your email" subtitle={`Enter the 6-digit code we sent to ${email || 'your email'}.`} />

      <OtpCodeInput
        value={otp}
        onChange={(value) => {
          handleOtpChange(value);
          if (error) setError('');
        }}
        autoFocus
      />
      <ResendCode waitSeconds={remainingResend} busy={isResending} onResend={() => void handleResend()} expiresSeconds={expiresSeconds} />
      <DevCode code={devOtp} />
      <AuthError message={error} />

      <AuthButton label="Continue" onPress={() => void handleVerify()} loading={isVerifying} disabled={otp.length !== 6} style={styles.primary} />
    </Screen>
  );
}

const createStyles = (_colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingBottom: spacing.xl,
    },
    primary: {
      marginTop: spacing.l,
    },
  });
