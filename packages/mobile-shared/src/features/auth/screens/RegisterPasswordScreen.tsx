import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { AuthButton } from '../components/AuthButton';
import { PASSWORD_MAX_BYTES, PasswordStrength, passwordStrength } from '../components/PasswordStrength';
import { SignupStep } from '../components/SignupStep';
import { authService } from '../../../lib/api/auth';
import { signup, signupError } from '../signupFlow';

/** Sign-up, step 4: a password, with a live strength meter instead of a second "confirm" box. */
export function RegisterPasswordScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const [password, setPassword] = useState(() => signup.get().password);
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { strong, tooLong } = passwordStrength(password);

  const handleContinue = async () => {
    if (!strong || checking) return;
    setChecking(true);
    setError(null);
    try {
      // The server also turns away passwords found in data breaches.
      await authService.checkPassword(password);
      signup.patch({ password });
      navigation.navigate('RegisterPhoneScreen');
    } catch (err) {
      setError(signupError(err, "We couldn't check this password. Please try again."));
    } finally {
      setChecking(false);
    }
  };

  const handleChange = (value: string) => {
    setPassword(value);
    if (error) setError(null);
  };

  return (
    <SignupStep
      step="password"
      title="Create a password"
      subtitle="You'll log in with your email and this password. Make it one you don't use anywhere else."
      footer={<AuthButton label="Continue" onPress={handleContinue} disabled={!strong} loading={checking} />}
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
        onChangeText={handleChange}
        error={error ?? (tooLong ? `Use at most ${PASSWORD_MAX_BYTES} characters.` : null)}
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
      <PasswordStrength password={password} />
    </SignupStep>
  );
}
