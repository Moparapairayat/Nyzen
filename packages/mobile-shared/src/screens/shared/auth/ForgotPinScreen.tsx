import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { userImages } from '../../../media/userImages';
import { AuthHeader } from './AuthHeader';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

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
    if (isResend && !resetId) {
      setError('Reset session missing. Please send code again.');
      return;
    }

    try {
      if (isResend) setIsResending(true);
      else setIsStarting(true);

      const response = await authService.startPinReset({
        email: trimmed,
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
    if (!initialEmail) return;
    requestOtp(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      : resetId
        ? 'Session expired. Please resend code.'
        : 'Send code to continue.';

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
        title="Forgot your PIN?"
        subtitle="Verify your email to reset transaction PIN securely."
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card style={styles.card}>
        <View style={styles.illustration}>
          <Image source={userImages.forgotPin} style={styles.image} resizeMode="contain" />
        </View>

        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Verify your identity</Text>
            <Text style={styles.cardSubtitle}>
              {resetId
                ? 'Enter the 6-digit code sent to your email.'
                : 'We will send a reset code to your registered email.'}
            </Text>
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
          onChangeText={(val) => {
            setEmail(val);
            if (resetId) {
              setResetId('');
              setCode('');
              setDevCode('');
              setResendSeconds(0);
              setExpiresSeconds(0);
            }
          }}
        />

        {resetId ? (
          <OtpCodeInput label="Verification Code" value={code} onChange={handleCodeChange} autoFocus />
        ) : null}

        <Text style={styles.expiresText}>{expiresLabel}</Text>

        {devCode ? (
          <View style={styles.devBox}>
            <Text style={styles.devTitle}>Dev OTP code</Text>
            <Text style={styles.devText}>{devCode}</Text>
          </View>
        ) : null}

        <Pressable
          style={styles.resendRow}
          disabled={!resetId || isResending || resendSeconds > 0 || isStarting}
          onPress={() => requestOtp(true)}
        >
          <Text style={styles.resendHint}>Did not get a code?</Text>
          <Text
            style={[
              styles.resendLink,
              (!resetId || isResending || resendSeconds > 0 || isStarting) && styles.resendLinkDisabled,
            ]}
          >
            {isResending
              ? 'Resending...'
              : resendSeconds > 0
                ? `Resend in ${resendSeconds}s`
                : 'Resend'}
          </Text>
        </Pressable>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        label={primaryLabel}
        style={styles.primaryAction}
        onPress={handleContinue}
        disabled={
          isStarting ||
          isVerifying ||
          (!resetId ? false : code.length !== 6) ||
          (resetId ? expiresSeconds <= 0 : false)
        }
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingTop: spacing.l,
    },
    card: {
      alignItems: 'center',
    },
    cardHeader: {
      position: 'relative',
      paddingRight: 44,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.m,
      width: '100%',
      marginTop: spacing.s,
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
    illustration: {
      width: '100%',
      alignItems: 'center',
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 18,
    },
    image: {
      width: 220,
      height: 160,
    },
    cardTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
      marginTop: spacing.s,
    },
    cardSubtitle: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
      textAlign: 'center',
    },
    expiresText: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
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
      width: '100%',
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      padding: spacing.s,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.primarySoft,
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
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
