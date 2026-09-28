import React, { useEffect, useRef, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { OtpCodeInput } from '../../../ui';
import { LoginButton, LoginStep } from '../components/LoginStep';
import { AuthError, DevCode, ResendCode } from '../components/AuthBits';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';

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
  const { challengeId, email, resendInSeconds, expiresInSeconds, devCode } = (route.params ?? {}) as Params;

  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [remainingResend, setRemainingResend] = useState(resendInSeconds ?? 0);
  const [devOtp, setDevOtp] = useState(devCode ?? '');
  const [expiresSeconds, setExpiresSeconds] = useState(expiresInSeconds ?? 0);
  // One check at a time, even when the last digit and the button arrive together.
  const verifyingRef = useRef(false);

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

  const handleVerify = async (code = otp) => {
    if (verifyingRef.current) return;
    setError('');
    if (!challengeId) {
      setError('Your log-in expired. Please log in again.');
      return;
    }
    if (code.trim().length !== 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    verifyingRef.current = true;
    setIsVerifying(true);
    try {
      const response = await authService.verifyLoginEmailOtp({
        challenge_id: challengeId,
        code: code.trim(),
      });
      const nextChallengeId = response.data?.challenge_id ?? challengeId;
      navigation.navigate('LoginSecurityPinScreen', {
        challengeId: nextChallengeId,
        email,
        expiresInSeconds: response.data?.expires_in_seconds ?? 0,
        fromPassword: true,
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setOtp('');
    } finally {
      verifyingRef.current = false;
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
    <LoginStep
      step={1}
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${email || 'your email'}. It checks itself when you type the last digit.`}
      footer={<LoginButton label="Continue" onPress={() => void handleVerify()} loading={isVerifying} disabled={otp.length !== 6} />}
    >
      <OtpCodeInput
        value={otp}
        onChange={(value) => {
          handleOtpChange(value);
          if (error) setError('');
          const digits = value.replace(/\D/g, '').slice(0, 6);
          if (digits.length === 6 && !isVerifying) void handleVerify(digits);
        }}
        autoFocus
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
      />
      <ResendCode waitSeconds={remainingResend} busy={isResending} onResend={() => void handleResend()} expiresSeconds={expiresSeconds} />
      <DevCode code={devOtp} />
      <AuthError message={error} />
    </LoginStep>
  );
}
