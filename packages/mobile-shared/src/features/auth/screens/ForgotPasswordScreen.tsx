import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FormField, Screen, spacing } from '../../../ui';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useTheme } from '../../../lib/hooks/useTheme';
import { AuthHeader } from '../components/AuthHeader';
import { AuthButton } from '../components/AuthButton';
import { AuthError, AuthLink } from '../components/AuthBits';

type Params = {
  email?: string;
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function getErrorMessage(error: unknown, fallback = 'Unable to send reset code. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function ForgotPasswordScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const initialEmail = ((route.params ?? {}) as Params).email ?? '';
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleSend = async () => {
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

    setIsSending(true);
    try {
      const response = await authService.startPasswordReset({ email: trimmed });
      const data = response.data;
      if (!data?.reset_id) throw new Error('Reset session was not created');
      navigation.navigate('ForgotPasswordOtpScreen', {
        email: trimmed,
        resetId: data.reset_id,
        resendInSeconds: data.resend_in_seconds ?? 30,
        expiresInSeconds: data.expires_in_seconds ?? 0,
        devCode: data.dev_code ?? '',
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader title="Reset your password" subtitle="Enter the email on your account and we'll send you a code." />

      <FormField
        label="Email"
        icon="mail"
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (error) setError('');
        }}
        returnKeyType="send"
        onSubmitEditing={() => void handleSend()}
      />
      <AuthError message={error} />

      <AuthButton label="Send code" onPress={() => void handleSend()} loading={isSending} style={styles.primary} />
      <AuthLink prefix="Remembered it?" label="Log in" onPress={() => navigation.navigate('LoginScreen')} />
    </Screen>
  );
}

const createStyles = (_colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingBottom: spacing.xl,
    },
    primary: {
      marginTop: spacing.s,
    },
  });
