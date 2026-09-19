import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { FormField, fonts, spacing } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { AuthButton } from './AuthButton';
import { SignupStep } from './SignupStep';
import { signup } from './signupFlow';

const LEVELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

/** Sign-up, step 4: a password, with a live strength meter instead of a second "confirm" box. */
export function RegisterPasswordScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [password, setPassword] = useState(() => signup.get().password);
  const [visible, setVisible] = useState(false);

  const checks: Array<[boolean, string]> = [
    [password.length >= 8, '8+ characters'],
    [/[A-Z]/.test(password), 'A–Z'],
    [/[a-z]/.test(password), 'a–z'],
    [/\d/.test(password), '0–9'],
  ];
  const score = checks.filter(([ok]) => ok).length;
  const strong = score === 4;
  const tone = strong ? colors.success : score >= 2 ? colors.warning : colors.danger;

  const handleContinue = () => {
    if (!strong) return;
    signup.patch({ password });
    navigation.navigate('RegisterPhoneScreen');
  };

  return (
    <SignupStep
      step="password"
      title="Create a password"
      subtitle="You'll log in with your email and this password. Make it one you don't use anywhere else."
      footer={<AuthButton label="Continue" onPress={handleContinue} disabled={!strong} />}
    >
      <FormField
        label="Password"
        icon="lock"
        placeholder="Create a password"
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        autoFocus
        returnKeyType="next"
        onSubmitEditing={handleContinue}
        value={password}
        onChangeText={setPassword}
        right={
          <Pressable
            onPress={() => setVisible((value) => !value)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          >
            <AppIcon name={visible ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
          </Pressable>
        }
      />
      <View style={styles.meterRow}>
        <View style={styles.meter}>
          {[1, 2, 3, 4].map((index) => (
            <View
              key={index}
              style={[styles.meterBar, password && index <= score ? { backgroundColor: tone } : null]}
            />
          ))}
        </View>
        {password ? <Text style={[styles.level, { color: tone }]}>{LEVELS[score]}</Text> : null}
      </View>
      <View style={styles.checks}>
        {checks.map(([ok, label]) => (
          <View key={label} style={[styles.check, ok && styles.checkOk]}>
            <AppIcon
              name={ok ? 'check' : 'circle'}
              size={11}
              color={ok ? colors.success : colors.muted}
              weight="bold"
            />
            <Text style={[styles.checkText, ok && { color: colors.success }]}>{label}</Text>
          </View>
        ))}
      </View>
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    meterRow: {
      marginTop: -spacing.s,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    meter: {
      flex: 1,
      flexDirection: 'row',
      gap: 6,
    },
    meterBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    level: {
      minWidth: 58,
      textAlign: 'right',
      fontSize: 12,
      fontFamily: fonts.bold,
    },
    checks: {
      marginTop: spacing.s + 4,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    checkOk: {
      backgroundColor: 'rgba(52,211,153,0.12)',
    },
    checkText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
  });
