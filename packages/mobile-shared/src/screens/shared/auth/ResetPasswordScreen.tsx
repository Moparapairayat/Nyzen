import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';

type Params = {
  email: string;
  resetToken: string;
};

function getPasswordChecks(value: string) {
  return {
    hasMinLength: value.length >= 8,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /\d/.test(value),
  };
}

function getErrorMessage(error: unknown, fallback = 'Failed to reset password. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function ResetPasswordScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { email, resetToken } = (route.params ?? {}) as Params;

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordChecks = useMemo(() => getPasswordChecks(password), [password]);
  const passwordScore = useMemo(
    () => Object.values(passwordChecks).filter(Boolean).length,
    [passwordChecks],
  );

  const handleSubmit = async () => {
    setError('');
    if (!resetToken) {
      setError('Reset token missing. Please restart password reset.');
      return;
    }
    if (!password.trim() || !confirmPassword.trim()) {
      setError('Please enter and confirm your new password.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (passwordScore < 4) {
      setError('Use a stronger password (8+ chars, uppercase, lowercase, number).');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.confirmPasswordReset({
        reset_token: resetToken,
        password,
      });
      navigation.navigate('ResetPasswordSuccessScreen');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Set New Password"
        subtitle={`Create a new password for ${email}`}
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Create new password</Text>
            <Text style={styles.cardSubtitle}>
              Your new password will be used for email sign in.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Input
          label="New Password"
          placeholder="Create a strong password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <Input
          label="Confirm Password"
          placeholder="Re-enter password"
          secureTextEntry
          value={confirmPassword}
          onChangeText={setConfirmPassword}
        />

        <View style={styles.passwordMeterRow}>
          {[1, 2, 3, 4].map((index) => (
            <View
              key={index}
              style={[
                styles.passwordMeterBar,
                index <= passwordScore && styles.passwordMeterBarActive,
              ]}
            />
          ))}
        </View>

        <View style={styles.passwordRules}>
          <Text style={[styles.passwordRule, passwordChecks.hasMinLength && styles.passwordRuleValid]}>
            - 8+ characters
          </Text>
          <Text style={[styles.passwordRule, passwordChecks.hasUppercase && styles.passwordRuleValid]}>
            - Uppercase letter
          </Text>
          <Text style={[styles.passwordRule, passwordChecks.hasLowercase && styles.passwordRuleValid]}>
            - Lowercase letter
          </Text>
          <Text style={[styles.passwordRule, passwordChecks.hasNumber && styles.passwordRuleValid]}>
            - Number
          </Text>
        </View>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button
        label={isSubmitting ? 'Updating...' : 'Update password'}
        style={styles.primaryAction}
        onPress={handleSubmit}
        disabled={isSubmitting}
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
    passwordMeterRow: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      flexDirection: 'row',
      gap: spacing.xs,
    },
    passwordMeterBar: {
      flex: 1,
      height: 6,
      borderRadius: 999,
      backgroundColor: colors.borderLight,
    },
    passwordMeterBarActive: {
      backgroundColor: colors.primary,
    },
    passwordRules: {
      marginBottom: spacing.xs,
    },
    passwordRule: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.muted,
      marginBottom: 2,
    },
    passwordRuleValid: {
      color: colors.primary,
      fontFamily: fonts.bold,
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
  });

