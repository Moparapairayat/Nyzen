import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { FormField, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { AuthButton } from './AuthButton';
import { AuthError } from './AuthBits';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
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
  const [showPassword, setShowPassword] = useState(false);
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

  const checks: Array<[boolean, string]> = [
    [passwordChecks.hasMinLength, '8+ characters'],
    [passwordChecks.hasUppercase, 'A–Z'],
    [passwordChecks.hasLowercase, 'a–z'],
    [passwordChecks.hasNumber, '0–9'],
  ];
  const strengthColor = passwordScore >= 4 ? colors.success : passwordScore >= 2 ? colors.warning : colors.danger;
  const matches = confirmPassword.length > 0 && confirmPassword === password;

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader title="Choose a new password" subtitle={email ? `For ${email}` : 'Make it one you have not used before.'} />

      <FormField
        label="New password"
        icon="lock"
        placeholder="New password"
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        value={password}
        onChangeText={setPassword}
        right={
          <Pressable
            onPress={() => setShowPassword((previous) => !previous)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <AppIcon name={showPassword ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
          </Pressable>
        }
      />
      <View style={styles.meter}>
        {[1, 2, 3, 4].map((index) => (
          <View key={index} style={[styles.meterBar, password && index <= passwordScore ? { backgroundColor: strengthColor } : null]} />
        ))}
      </View>
      <View style={styles.checks}>
        {checks.map(([ok, label]) => (
          <View key={label} style={[styles.check, ok && styles.checkOk]}>
            <AppIcon name={ok ? 'check' : 'circle'} size={11} color={ok ? colors.success : colors.muted} weight="bold" />
            <Text style={[styles.checkText, ok && { color: colors.success }]}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.confirm}>
        <FormField
          label="Confirm new password"
          icon="lock"
          placeholder="Enter it again"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          error={confirmPassword.length >= password.length && confirmPassword.length > 0 && !matches ? "Passwords don't match." : null}
          right={matches ? <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" /> : undefined}
        />
      </View>

      <AuthError message={error} />
      <AuthButton label="Update password" onPress={() => void handleSubmit()} loading={isSubmitting} style={styles.primary} />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingBottom: spacing.xl,
    },
    meter: {
      marginTop: -spacing.s,
      flexDirection: 'row',
      gap: 6,
    },
    meterBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    checks: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    checkOk: {
      backgroundColor: 'rgba(52,211,153,0.12)',
    },
    checkText: {
      fontSize: 11,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    confirm: {
      marginTop: spacing.m,
    },
    primary: {
      marginTop: spacing.l,
    },
  });
