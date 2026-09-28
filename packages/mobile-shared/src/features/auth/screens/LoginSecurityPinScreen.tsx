import React, { useEffect, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PinPad, usePinPolicy } from '../../../ui';
import { LoginLink, LoginStep } from '../components/LoginStep';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { useAuth } from '../../../app/providers/AuthProvider';

type Params = {
  challengeId: string;
  email: string;
  expiresInSeconds?: number;
  /** Came here from the password and the email code (not from Google or Apple). */
  fromPassword?: boolean;
};

function getErrorMessage(error: unknown, fallback = 'PIN verification failed. Please try again.') {
  return extractApiErrorMessage(error, fallback);
}

export function LoginSecurityPinScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { signIn } = useAuth();
  const { challengeId, email, expiresInSeconds, fromPassword } = (route.params ?? {}) as Params;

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

  const pinLength =
    pinPolicy.minLength === pinPolicy.maxLength ? `${pinPolicy.maxLength}-digit` : `${pinPolicy.minLength}–${pinPolicy.maxLength} digit`;

  return (
    <LoginStep
      step={fromPassword ? 2 : undefined}
      title="Enter your PIN"
      subtitle={fromPassword ? 'The last step. It opens as soon as the PIN is in.' : `Welcome back${email ? `, ${email}` : ''}. Your PIN opens the account.`}
    >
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
        hint={
          expiresInSeconds
            ? expiresSeconds > 0
              ? `Your ${pinLength} PIN · ${minutes}:${seconds} left`
              : 'This log-in expired. Go back and log in again.'
            : `Your ${pinLength} PIN`
        }
      />

      <LoginLink label="Forgot your PIN?" onPress={() => navigation.navigate('ForgotPinScreen', { email })} />
    </LoginStep>
  );
}
