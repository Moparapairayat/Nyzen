import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
import { AuthHeader } from './AuthHeader';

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
      <AuthHeader
        title="Forgot Password"
        subtitle="Verify your email to reset password securely."
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Reset your password</Text>
            <Text style={styles.cardSubtitle}>Enter the email address linked to your account.</Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="key-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Input
          label="Email"
          placeholder="you@example.com"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        label={isSending ? 'Sending code...' : 'Send code'}
        onPress={handleSend}
        style={styles.primaryAction}
        disabled={isSending}
      />

      <View style={styles.footerRow}>
        <Text style={styles.footerText}>Remembered your password?</Text>
        <Pressable onPress={() => navigation.navigate('LoginScreen')}>
          <Text style={styles.footerLink}>Login</Text>
        </Pressable>
      </View>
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
      fontFamily: fonts.regular,
      color: colors.body,
      lineHeight: 18,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
    primaryAction: {
      width: '100%',
      marginTop: spacing.s,
    },
    footerRow: {
      marginTop: spacing.m,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    footerText: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footerLink: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });

