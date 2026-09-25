import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, Screen, spacing } from '../../../ui';
import { AuthHeader } from '../components/AuthHeader';
import { AuthButton } from '../components/AuthButton';
import { AuthError } from '../components/AuthBits';
import { useTheme } from '../../../lib/hooks/useTheme';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { pinVault } from '../../../lib/storage/pinVault';

type Params = {
  resetToken: string;
};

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

export function ResetPinScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const { resetToken } = (route.params ?? {}) as Params;

  const pinDigits = 6;
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePinChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, pinDigits);
    setPin(cleaned);
  };

  const handlePinConfirmChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, pinDigits);
    setConfirmPin(cleaned);
  };

  const handleReset = async () => {
    setError('');
    if (!resetToken) {
      setError('Reset token missing. Please restart PIN reset.');
      return;
    }
    if (!pin.trim() || !confirmPin.trim()) {
      setError('Please enter and confirm your new PIN.');
      return;
    }
    if (pin.trim().length !== pinDigits) {
      setError(`PIN must be exactly ${pinDigits} digits.`);
      return;
    }
    if (pin.trim() !== confirmPin.trim()) {
      setError('PINs do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.confirmPinReset({
        reset_token: resetToken,
        pin: pin.trim(),
      });
      // The saved PIN behind the fingerprint is now wrong.
      void pinVault.forget();
      navigation.navigate('ResetPinSuccessScreen');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const matches = confirmPin.length > 0 && confirmPin === pin;

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Set a new PIN"
        subtitle={`${pinDigits} digits. You'll use it to log in and approve payments.`}
      />

      <FormField
        label="New PIN"
        icon="lock"
        placeholder={`${pinDigits}-digit PIN`}
        secureTextEntry
        keyboardType="number-pad"
        value={pin}
        onChangeText={handlePinChange}
        maxLength={pinDigits}
      />
      <FormField
        label="Confirm new PIN"
        icon="lock"
        placeholder="Enter it again"
        secureTextEntry
        keyboardType="number-pad"
        value={confirmPin}
        onChangeText={handlePinConfirmChange}
        maxLength={pinDigits}
        error={confirmPin.length === pinDigits && !matches ? "PINs don't match." : null}
        right={matches ? <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" /> : undefined}
      />

      <AuthError message={error} />
      <AuthButton
        label="Save new PIN"
        onPress={() => void handleReset()}
        loading={isSubmitting}
        disabled={pin.length !== pinDigits || confirmPin.length !== pinDigits}
        style={styles.primary}
      />
    </Screen>
  );
}

const createStyles = (_colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingBottom: spacing.xl,
    },
    primary: {
      marginTop: spacing.m,
    },
  });
