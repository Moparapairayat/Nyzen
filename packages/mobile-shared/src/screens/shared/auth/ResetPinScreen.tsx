import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';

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
      navigation.navigate('ResetPinSuccessScreen');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Set new PIN"
        subtitle="Create a new PIN to secure your account."
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Create new PIN</Text>
            <Text style={styles.cardSubtitle}>Your PIN protects sensitive actions in the app.</Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="key-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Input
          label="New PIN"
          placeholder="Enter new PIN"
          secureTextEntry
          keyboardType="numeric"
          value={pin}
          onChangeText={handlePinChange}
          maxLength={pinDigits}
        />
        <Input
          label="Confirm PIN"
          placeholder="Re-enter new PIN"
          secureTextEntry
          keyboardType="numeric"
          value={confirmPin}
          onChangeText={handlePinConfirmChange}
          maxLength={pinDigits}
        />
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={isSubmitting ? 'Updating...' : 'Confirm PIN'}
        style={styles.primaryAction}
        onPress={handleReset}
        disabled={isSubmitting || pin.length !== pinDigits || confirmPin.length !== pinDigits}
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
      fontFamily: fonts.regular,
      color: colors.body,
      lineHeight: 18,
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

