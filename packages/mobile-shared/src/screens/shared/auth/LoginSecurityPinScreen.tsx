import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useAuth } from '../../../auth/AuthProvider';
import { useTheme } from '../../../hooks/useTheme';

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

  const handlePinChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6);
    setPin(cleaned);
  };

  const handleSubmit = async () => {
    setError('');
    if (!challengeId) {
      setError('Login session missing. Please sign in again.');
      return;
    }
    if (!pin.trim() || pin.trim().length !== 6) {
      setError('Enter your 6-digit transaction PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.verifyLoginPin({
        challenge_id: challengeId,
        pin: pin.trim(),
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
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Security PIN"
        subtitle={`Final verification for ${email}`}
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Enter transaction PIN</Text>
            <Text style={styles.cardSubtitle}>
              Use the same PIN you set during registration to complete sign in.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Input
          label="Transaction PIN"
          placeholder="Enter your PIN"
          secureTextEntry
          keyboardType="numeric"
          value={pin}
          onChangeText={handlePinChange}
          maxLength={6}
        />
        {expiresInSeconds ? (
          <Text style={styles.expiresText}>
            Session expires in {Math.floor(expiresSeconds / 60)}:
            {String(expiresSeconds % 60).padStart(2, '0')}
          </Text>
        ) : null}
        <Pressable onPress={() => navigation.navigate('ForgotPinScreen', { email })}>
          <Text style={styles.forgotLink}>Forgot PIN?</Text>
        </Pressable>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        label={isSubmitting ? 'Verifying...' : 'Login'}
        style={styles.primaryAction}
        onPress={handleSubmit}
        disabled={isSubmitting || pin.length !== 6}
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
    forgotLink: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.primary,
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
