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
      <AuthHeader title="Check your email" subtitle={`Enter the 6-digit reset code we sent to ${email || 'your email'}.`} />

      <OtpCodeInput
        value={otp}
        onChange={(value) => {
          handleOtpChange(value);
          if (error) setError('');
        }}
        autoFocus
      />
      <ResendCode waitSeconds={resendSeconds} busy={isResending} onResend={() => void handleResend()} expiresSeconds={expiresSeconds} />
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
