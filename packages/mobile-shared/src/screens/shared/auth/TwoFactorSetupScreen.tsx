import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';

import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
export function TwoFactorSetupScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Setup 2FA"
        subtitle="Add an extra layer of security to your account."
        logoSource={userImages.logoIcon}
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Secure your account</Text>
            <Text style={styles.cardSubtitle}>
              Follow the steps below to connect your authenticator app.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="shield-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <View style={styles.qrBox}>
          <View style={styles.qrInner} />
          <Text style={styles.qrLabel}>QR Code</Text>
        </View>
        <View style={styles.stepRow}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepNumber}>1</Text>
          </View>
          <Text style={styles.stepText}>Open your authenticator app.</Text>
        </View>
        <View style={styles.stepRow}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepNumber}>2</Text>
          </View>
          <Text style={styles.stepText}>Scan the QR code above.</Text>
        </View>
        <View style={styles.stepRow}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepNumber}>3</Text>
          </View>
          <Text style={styles.stepText}>Enter the 6-digit code to finish.</Text>
        </View>
      </Card>
      <Button label="Continue" style={styles.primaryAction} />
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
  qrBox: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: spacing.m,
    marginBottom: spacing.m,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  qrInner: {
    width: 120,
    height: 120,
    borderRadius: 12,
    backgroundColor: colors.border,
    marginBottom: spacing.s,
  },
  qrLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.s,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.s,
  },
  stepNumber: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.white,
  },
  stepText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
  },
  primaryAction: {
    width: '100%',
  },
  });
