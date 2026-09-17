import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { useAuth } from '../../../auth/AuthProvider';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

type RouteParams = {
  phone?: string;
  email?: string;
  channel?: 'sms' | 'email' | 'whatsapp';
};

function getErrorMessage(error: unknown, fallback = 'Verification failed. Please try again.') {
  return extractApiErrorMessage(error, fallback);
}

export function OtpVerificationScreen() {
  const route = useRoute<any>();
  const { signIn } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { phone, email, channel } = (route.params ?? {}) as RouteParams;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const handleCodeChange = (value: string) => {
    const cleaned = value.replace(/\\D/g, '').slice(0, 6);
    setCode(cleaned);
  };

  const contactLabel = useMemo(() => phone ?? email ?? 'your contact', [phone, email]);
  const otpType = useMemo(() => channel ?? (phone ? 'whatsapp' : 'email'), [channel, phone]);
  const otpChannelLabel = useMemo(
    () => (otpType === 'email' ? 'email' : otpType === 'whatsapp' ? 'WhatsApp' : 'SMS'),
    [otpType],
  );

  const handleVerify = async () => {
    setError('');
    if (!code.trim()) {
      setError('Verification code is required.');
      return;
    }
    if (!phone && !email) {
      setError('Missing contact info. Please go back and try again.');
      return;
    }
    setIsVerifying(true);
    try {
      const response = await authService.verifyOtp({
        phone,
        email,
        token: code.trim(),
        type: otpType,
      });
      const token = response.data?.access_token;
      const refreshToken = (response.data as any)?.refresh_token as string | undefined;
      const tokenType = response.data?.token_type as string | undefined;
      const user = response.data?.user as Record<string, any> | undefined;
      if (!token || !user) {
        throw new Error('Invalid OTP verify response');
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
      );
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="OTP Verification"
        subtitle={`We've sent a verification code to ${contactLabel}.`}
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Enter verification code</Text>
            <Text style={styles.cardSubtitle}>
              Use the 6-digit code sent via {otpChannelLabel} to confirm your account.
            </Text>
          </View>
        <View style={styles.cardBadge}>
          <Ionicons name="mail-outline" size={16} color={colors.primary} />
        </View>
        </View>
        <OtpCodeInput label="Verification Code" value={code} onChange={handleCodeChange} autoFocus />
        <View style={styles.tipRow}>
          <Ionicons name="time-outline" size={14} color={colors.muted} />
          <Text style={styles.tipText}>Code expires in 10 minutes.</Text>
        </View>
        <Pressable
          style={styles.resendRow}
          onPress={async () => {
            if (!phone && !email) {
              setError('Missing contact info. Please go back and try again.');
              return;
            }
            setError('');
            try {
              await authService.startOtp({
                phone,
                email,
                channel: otpType,
              });
            } catch (error) {
              setError(getErrorMessage(error, 'Failed to resend code. Please try again.'));
            }
          }}
        >
          <Text style={styles.resendHint}>Did not receive it?</Text>
          <Text style={styles.resendLink}>Resend code</Text>
        </Pressable>
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={isVerifying ? 'Verifying...' : 'Continue'}
        style={styles.primaryAction}
        onPress={handleVerify}
        disabled={isVerifying}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
  content: {
    paddingTop: spacing.l,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.text,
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
  cardSubtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.m,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.s,
  },
  tipText: {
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
  primaryAction: {
    width: '100%',
  },
  error: {
    marginTop: spacing.s,
    color: colors.danger,
    fontFamily: fonts.regular,
  },
  });
