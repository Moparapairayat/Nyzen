import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';

import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
export function TwoFactorVerificationScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [code, setCode] = useState('');
  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="2FA Verification"
        subtitle="Enter the 6-digit code from your authenticator app."
        logoSource={userImages.logoIcon}
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Verify your code</Text>
            <Text style={styles.cardSubtitle}>
              Open your authenticator app and enter the latest code.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="keypad-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <OtpCodeInput label="Verification Code" value={code} onChange={setCode} autoFocus textContentType="none" />
        <View style={styles.tipRow}>
          <Ionicons name="information-circle-outline" size={14} color={colors.muted} />
          <Text style={styles.tipText}>Codes refresh every 30 seconds.</Text>
        </View>
        <Pressable style={styles.resendRow}>
          <Text style={styles.resendHint}>Lost your device?</Text>
          <Text style={styles.resendLink}>Use recovery code</Text>
        </Pressable>
      </Card>
      <Button label="Verify" style={styles.primaryAction} />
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
  });
