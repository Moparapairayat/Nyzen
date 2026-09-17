import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen, fonts, radius, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';

import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
export function ResetPinSuccessScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="PIN Updated"
        subtitle="Your new PIN is ready to use."
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="checkmark-circle" size={56} color={colors.success} />
        </View>
        <Text style={styles.title}>PIN reset successful</Text>
        <Text style={styles.subtitle}>
          You can now sign in using your updated PIN.
        </Text>
      </Card>
      <Button
        label="Back to Sign in"
        onPress={() => navigation.navigate('LoginScreen')}
        style={styles.primaryAction}
      />
      <Pressable onPress={() => navigation.navigate('LoginScreen')} style={styles.linkRow}>
        <Text style={styles.linkText}>Return to login</Text>
      </Pressable>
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
    paddingVertical: spacing.xl,
  },
  iconWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: spacing.m,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts.bold,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.body,
    textAlign: 'center',
  },
  primaryAction: {
    width: '100%',
    marginTop: spacing.l,
  },
  linkRow: {
    marginTop: spacing.s,
    alignItems: 'center',
  },
  linkText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  });
