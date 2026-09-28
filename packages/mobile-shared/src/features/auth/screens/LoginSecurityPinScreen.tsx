import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PinPad, Screen, fonts, spacing, usePinPolicy } from '../../../ui';
import { AuthHeader } from '../components/AuthHeader';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../lib/hooks/useTheme';

type Params = {
  challengeId: string;
  email: string;
  expiresInSeconds?: number;
};

function getErrorMessage(error: unknown, fallback = 'PIN verification failed. Please try again.') {
  return extractApiErrorMessage(error, fallback);
}

export function LoginSecurityPinScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { signIn } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { challengeId, email, expiresInSeconds } = (route.params ?? {}) as Params;

  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expiresSeconds, setExpiresSeconds] = useState(expiresInSeconds ?? 0);

  useEffect(() => {
    if (expiresSeconds <= 0) return;
    const timer = setInterval(() => {
      setExpiresSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresSeconds]);

  // The PIN is as long as the server's PIN rule says, not always six digits.
  const pinPolicy = usePinPolicy();

  const handleSubmit = async (value = pin) => {
    setError('');
    if (!challengeId) {
      setError('Your login session is missing. Please log in again.');
      return;
    }
    const length = value.trim().length;
    if (length < pinPolicy.minLength || length > pinPolicy.maxLength) {
      setError('Enter your PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.verifyLoginPin({
        challenge_id: challengeId,
        pin: value.trim(),
      });
      const token = response.data?.access_token;
      const refreshToken = (response.data as any)?.refresh_token as string | undefined;
      const tokenType = response.data?.token_type as string | undefined;
      const user = response.data?.user as Record<string, any> | undefined;
      if (!token || !user) {
        throw new Error('Invalid login response');
      }
      const userRole = (user.role as 'user' | 'merchant') ?? 'user';
      await signIn(
        {
          token,
          refreshToken,
          tokenType,
          user: {
            ...user,
            balance: user.balance ?? 0,
            role: userRole,
          },
          role: userRole,
        },
        'ready',
      );
    } catch (err) {
      setError(getErrorMessage(err));
      setPin('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const minutes = Math.floor(expiresSeconds / 60);
  const seconds = String(expiresSeconds % 60).padStart(2, '0');

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader title="Enter your PIN" subtitle={`The last step to log in${email ? ` as ${email}` : ''}.`} />

      <PinPad
        pin={pin}
        onChange={(value) => {
          setPin(value);
          if (error) setError('');
        }}
        onComplete={(value) => void handleSubmit(value)}
        policy={pinPolicy}
        busy={isSubmitting}
        error={error || null}
        hint={expiresInSeconds ? (expiresSeconds > 0 ? `Session expires in ${minutes}:${seconds}` : 'Session expired. Log in again.') : 'Your 6-digit transaction PIN'}
      />

      <Pressable style={styles.forgot} onPress={() => navigation.navigate('ForgotPinScreen', { email })} hitSlop={8} accessibilityRole="button">
        <Text style={styles.forgotText}>Forgot your PIN?</Text>
      </Pressable>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingBottom: spacing.xl,
    },
    forgot: {
      marginTop: spacing.l,
      alignSelf: 'center',
    },
    forgotText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
  });
