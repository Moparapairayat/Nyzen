import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../../hooks/useTheme';

export function EmailVerificationScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const handleVerify = () => {
    setError('');
    if (!code.trim()) {
      setError('Verification code is required.');
      return;
    }
    setIsVerifying(true);
    setTimeout(() => {
      setIsVerifying(false);
      navigation.reset({
        index: 0,
        routes: [{ name: 'RegisterScreen' }],
      });
    }, 150);
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Email Verification"
        subtitle="Use the main registration flow to verify and continue setup."
        logoSource={userImages.logoIcon}
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Enter verification code</Text>
            <Text style={styles.cardSubtitle}>
              Enter the 6-digit code to continue registration setup.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="mail-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <OtpCodeInput label="Verification Code" value={code} onChange={setCode} autoFocus />
        <View style={styles.tipRow}>
          <Ionicons name="time-outline" size={14} color={colors.muted} />
          <Text style={styles.tipText}>Code expires in 10 minutes.</Text>
        </View>
        <Pressable style={styles.resendRow} onPress={() => setError('')}>
          <Text style={styles.resendHint}>Did not receive it?</Text>
          <Text style={styles.resendLink}>Resend code</Text>
        </Pressable>
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label={isVerifying ? 'Verifying...' : 'Continue setup'} style={styles.primaryAction} onPress={handleVerify} />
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
