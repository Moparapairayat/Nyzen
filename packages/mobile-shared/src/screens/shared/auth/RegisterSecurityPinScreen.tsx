import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { userImages } from '../../../media/userImages';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { useTheme } from '../../../hooks/useTheme';

type Params = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  registrationOtpToken: string;
};

type PinPolicy = {
  minLength: number;
  maxLength: number;
};

const DEFAULT_PIN_POLICY: PinPolicy = {
  minLength: 6,
  maxLength: 6,
};

function getErrorMessage(error: unknown, fallback = 'Failed to create account. Please try again.') {
  return extractApiErrorMessage(error, fallback);
}

export function RegisterSecurityPinScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { firstName, lastName, email, password, registrationOtpToken } = (route.params ?? {}) as Params;
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pinPolicy, setPinPolicy] = useState<PinPolicy>(DEFAULT_PIN_POLICY);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pinMinDigits = pinPolicy.minLength;
  const pinMaxDigits = pinPolicy.maxLength;

  React.useEffect(() => {
    let active = true;

    authService
      .getPinPolicy()
      .then((response) => {
        if (!active) return;
        const minLength = Math.max(4, Math.min(10, Number(response.data?.min_length ?? 6)));
        const maxLength = Math.max(minLength, Math.min(12, Number(response.data?.max_length ?? minLength)));
        setPinPolicy({
          minLength,
          maxLength,
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const handleNext = async () => {
    setError('');
    if (!firstName || !lastName || !email || !password) {
      setError('Registration data is missing. Please start again.');
      return;
    }
    if (!registrationOtpToken) {
      setError('Please verify your email OTP first.');
      return;
    }
    if (!pin.trim() || !confirm.trim()) {
      setError('Please enter and confirm your security PIN.');
      return;
    }
    if (pin.trim() !== confirm.trim()) {
      setError('PINs do not match.');
      return;
    }
    if (pin.trim().length < pinMinDigits || pin.trim().length > pinMaxDigits) {
      setError(
        pinMinDigits === pinMaxDigits
          ? `PIN must be exactly ${pinMinDigits} digits.`
          : `PIN must be ${pinMinDigits}-${pinMaxDigits} digits.`,
      );
      return;
    }
    setIsSubmitting(true);
    try {
      const registrationResponse = await authService.register({
        first_name: firstName,
        last_name: lastName,
        email,
        password,
        pin: pin.trim(),
        registration_otp_token: registrationOtpToken,
      });
      navigation.navigate('RegisterSuccessScreen', {
        registrationSuccess: registrationResponse.data?.registration_success ?? undefined,
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Security PIN"
        subtitle="Set a security PIN for sensitive actions."
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Create security PIN</Text>
            <Text style={styles.cardSubtitle}>
              This PIN will be required for transactions.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
          </View>
        </View>
        <Input
          label="Security PIN"
          placeholder={
            pinMinDigits === pinMaxDigits
              ? `Enter ${pinMinDigits}-digit PIN`
              : `Enter ${pinMinDigits}-${pinMaxDigits} digit PIN`
          }
          secureTextEntry
          keyboardType="numeric"
          value={pin}
          onChangeText={(value) => setPin(value.replace(/\D/g, '').slice(0, pinMaxDigits))}
          maxLength={pinMaxDigits}
        />
        <Input
          label="Confirm Security PIN"
          placeholder="Re-enter security PIN"
          secureTextEntry
          keyboardType="numeric"
          value={confirm}
          onChangeText={(value) => setConfirm(value.replace(/\D/g, '').slice(0, pinMaxDigits))}
          maxLength={pinMaxDigits}
        />
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={isSubmitting ? 'Creating account...' : 'Continue'}
        style={styles.primaryAction}
        onPress={handleNext}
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
    fontFamily: fonts.regular,
    color: colors.body,
    lineHeight: 18,
  },
  primaryAction: {
    width: '100%',
    marginTop: spacing.s,
  },
  error: {
    marginTop: spacing.s,
    color: colors.danger,
    fontFamily: fonts.regular,
  },
  });
