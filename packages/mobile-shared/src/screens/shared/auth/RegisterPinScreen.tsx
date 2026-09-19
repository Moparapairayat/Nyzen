import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PinPad, fonts, spacing, usePinPolicy } from '../../../components/ui';
import { useTheme } from '../../../hooks/useTheme';
import { SignupStep } from './SignupStep';
import { signup } from './signupFlow';

/** Rejects PINs anyone would guess first: one digit repeated, or a straight run. */
function isGuessable(pin: string) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const digits = pin.split('').map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]);
  return steps.every((step) => step === 1) || steps.every((step) => step === -1);
}

/** Sign-up, step 6: the PIN, typed twice on the keypad. */
export function RegisterPinScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const policy = usePinPolicy();
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const confirming = first !== '';

  const startAgain = () => {
    setFirst('');
    setPin('');
  };

  const handleComplete = (value: string) => {
    if (!confirming) {
      if (isGuessable(value)) {
        setError('That PIN is too easy to guess. Try one without repeats or runs.');
        setPin('');
        return;
      }
      setError('');
      setFirst(value);
      setPin('');
      return;
    }
    if (value !== first) {
      setError("Those PINs didn't match. Let's try again.");
      startAgain();
      return;
    }
    signup.patch({ pin: value });
    navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterNameScreen');
    // Clear the keypad behind us, so coming back starts fresh.
    setTimeout(startAgain, 400);
  };

  const digits =
    policy.minLength === policy.maxLength
      ? `${policy.maxLength} digits`
      : `${policy.minLength}–${policy.maxLength} digits`;

  return (
    <SignupStep
      step="pin"
      title={confirming ? 'Confirm your PIN' : 'Create your PIN'}
      subtitle={
        confirming ? 'Type the same PIN again.' : `${digits} to approve payments and log in. Keep it to yourself.`
      }
    >
      <PinPad
        pin={pin}
        onChange={(value) => {
          setPin(value);
          if (error && value) setError('');
        }}
        onComplete={handleComplete}
        policy={policy}
        error={error || null}
        hint={confirming ? 'Almost there' : 'Avoid birthdays and 123456'}
      />
      {confirming ? (
        <Pressable onPress={startAgain} hitSlop={8} accessibilityRole="button" style={styles.again}>
          <Text style={styles.againText}>Start again</Text>
        </Pressable>
      ) : null}
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    again: {
      marginTop: spacing.m,
      alignSelf: 'center',
    },
    againText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
  });
