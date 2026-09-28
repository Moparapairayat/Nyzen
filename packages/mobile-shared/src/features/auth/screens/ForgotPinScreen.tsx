import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FormField, OtpCodeInput, Screen, spacing } from '../../../ui';
import { AppIcon } from '../../../ui/AppIcon';
import { AuthHeader } from '../components/AuthHeader';
import { AuthButton } from '../components/AuthButton';
import { AuthError, DevCode, ResendCode } from '../components/AuthBits';
import { useTheme } from '../../../lib/hooks/useTheme';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';

type Params = {
  email?: string;
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getErrorMessage(error: unknown, fallback = 'Failed to reset PIN. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function ForgotPinScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const initialEmail = ((route.params ?? {}) as Params).email ?? '';
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetId, setResetId] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [expiresSeconds, setExpiresSeconds] = useState(0);
  const [devCode, setDevCode] = useState('');

  const handleCodeChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6);
    setCode(cleaned);
  };

  const requestOtp = async (isResend = false) => {
    setError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Email is required.');
      return;
    }
    if (!isValidEmail(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password too. An email code alone can’t change your PIN.');
      return;
    }
    if (isResend && !resetId) {
      setError('Reset session missing. Please send code again.');
      return;
    }

    try {
      if (isResend) setIsResending(true);
      else setIsStarting(true);

      const response = await authService.startPinReset({
        email: trimmed,
        password,
        reset_id: isResend ? resetId : undefined,
      });
      const data = response.data;
      if (!data?.reset_id) throw new Error('Reset session was not created');
      setResetId(data.reset_id);
      setResendSeconds(data.resend_in_seconds ?? 30);
      setExpiresSeconds(data.expires_in_seconds ?? 0);
      setDevCode(data.dev_code ?? '');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to send reset code. Please try again.'));
    } finally {
      setIsStarting(false);
      setIsResending(false);
    }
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


  const handleContinue = async () => {
    setError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Email is required.');
      return;
    }
    if (!resetId) {
      requestOtp(false);
      return;
    }
    if (code.length !== 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (expiresSeconds <= 0) {
      setError('Reset session expired. Please resend code.');
      return;
    }

    setIsVerifying(true);
    try {
      const response = await authService.verifyPinReset({
        reset_id: resetId,
        email: trimmed,
        code: code.trim(),
      });
      const token = response.data?.reset_token;
      if (!token) throw new Error('Invalid PIN reset verify response');
      navigation.navigate('ResetPinScreen', { resetToken: token });
    } catch (err) {
      setError(getErrorMessage(err, 'Code verification failed. Please try again.'));
    } finally {
      setIsVerifying(false);
    }
  };

  const primaryLabel = !resetId
    ? isStarting
      ? 'Sending code...'
      : 'Send code'
    : isVerifying
      ? 'Verifying...'
      : 'Continue';

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title={resetId ? 'Check your email' : 'Forgot your PIN?'}
        subtitle={resetId ? `Enter the 6-digit code we sent to ${email}.` : "Enter your email and password, and we'll email you a code to set a new PIN."}
      />

      <FormField
        label="Email"
        icon="mail"
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        value={email}
        onChangeText={(val) => {
          setEmail(val);
          if (error) setError('');
          if (resetId) {
            setResetId('');
            setCode('');
            setDevCode('');
            setResendSeconds(0);
            setExpiresSeconds(0);
          }
        }}
      />

      {!resetId ? (
        <FormField
          label="Password"
          icon="lock"
          placeholder="Your NyZen password"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          value={password}
          onChangeText={(val) => {
            setPassword(val);
            if (error) setError('');
          }}
          right={
            <Pressable
              onPress={() => setShowPassword((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <AppIcon name={showPassword ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
            </Pressable>
          }
        />
      ) : null}

      {resetId ? (
        <>
          <OtpCodeInput
            value={code}
            onChange={(value) => {
              handleCodeChange(value);
              if (error) setError('');
            }}
            autoFocus
          />
          <ResendCode
            waitSeconds={resendSeconds}
            busy={isResending || isStarting}
            onResend={() => void requestOtp(true)}
            expiresSeconds={expiresSeconds}
          />
          <DevCode code={devCode} />
        </>
      ) : null}

      <AuthError message={error} />

      <AuthButton
        label={primaryLabel}
        onPress={() => void handleContinue()}
        loading={isStarting || isVerifying}
        disabled={(resetId ? code.length !== 6 : false) || (resetId ? expiresSeconds <= 0 : false)}
        style={styles.primary}
      />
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
