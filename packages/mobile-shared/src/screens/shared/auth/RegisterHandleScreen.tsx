import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppIcon } from '../../../components/ui/AppIcon';
import { FormField, fonts, radius, spacing } from '../../../components/ui';
import { authService } from '../../../services/ui/auth';
import { useTheme } from '../../../hooks/useTheme';
import { AuthButton } from './AuthButton';
import { AuthError } from './AuthBits';
import { SignupStep } from './SignupStep';
import { saveDraft, signup, signupError } from './signupFlow';

type UsernamePolicy = {
  minLength: number;
  maxLength: number;
  allowedCharsHint: string;
};

const DEFAULT_POLICY: UsernamePolicy = {
  minLength: 3,
  maxLength: 20,
  allowedCharsHint: 'letters, numbers, dot, underscore',
};

function normalizeUsername(value: string, maxLength: number) {
  return value
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, maxLength);
}

function isUsernameValid(value: string, minLength: number, maxLength: number) {
  if (value.length < minLength || value.length > maxLength) return false;
  return /^[a-z][a-z0-9._]*$/.test(value);
}

function buildSuggestions(firstName: string, lastName: string, email: string, policy: UsernamePolicy) {
  const { minLength, maxLength } = policy;
  const first = normalizeUsername(firstName, maxLength);
  const last = normalizeUsername(lastName, maxLength);
  const fromEmail = normalizeUsername(email.split('@')[0] ?? '', maxLength);
  const bases = [
    [first, last].filter(Boolean).join('.'),
    [first, last].filter(Boolean).join(''),
    [first, last.slice(0, 1)].filter(Boolean).join(''),
    fromEmail,
  ]
    .filter(Boolean)
    .map((item) => (/^[a-z]/.test(item) ? item : `u${item}`).slice(0, maxLength));
  const extras = bases.slice(0, 2).map((base) => `${base}${new Date().getFullYear() % 100}`.slice(0, maxLength));
  return [...bases, ...extras]
    .filter((item, index, all) => all.indexOf(item) === index)
    .filter((item) => isUsernameValid(item, minLength, maxLength))
    .slice(0, 5);
}

/** Sign-up, step 10: the @username people can pay, with a few free ideas to tap. */
export function RegisterHandleScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { firstName, lastName, email } = signup.get();
  const [policy, setPolicy] = useState<UsernamePolicy>(DEFAULT_POLICY);
  const [input, setInput] = useState(() => signup.get().username);
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    authService
      .getUsernamePolicy()
      .then((response) => {
        if (!active) return;
        const minLength = Math.max(3, Math.min(20, Number(response.data?.min_length ?? 3)));
        const maxLength = Math.max(minLength, Math.min(30, Number(response.data?.max_length ?? 20)));
        setPolicy({
          minLength,
          maxLength,
          allowedCharsHint: String(response.data?.allowed_chars_hint ?? DEFAULT_POLICY.allowedCharsHint),
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const username = useMemo(() => normalizeUsername(input, policy.maxLength), [input, policy.maxLength]);
  const valid = isUsernameValid(username, policy.minLength, policy.maxLength);
  const suggestions = useMemo(
    () => buildSuggestions(firstName, lastName, email, policy),
    [firstName, lastName, email, policy],
  );

  useEffect(() => {
    setError('');
    setAvailable(null);
    if (!valid) {
      setChecking(false);
      return undefined;
    }
    let active = true;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const response = await authService.checkUsername({ username });
        if (active) setAvailable(Boolean(response.data?.available));
      } catch (err) {
        if (active) setError(signupError(err, "We couldn't check this username. Please try again."));
      } finally {
        if (active) setChecking(false);
      }
    }, 450);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username, valid]);

  const handleContinue = () => {
    if (!valid || available !== true) return;
    signup.patch({ username });
    saveDraft({ username });
    navigation.navigate('RegisterReviewScreen');
  };

  const fieldError = username
    ? !valid
      ? `Start with a letter. ${policy.minLength}–${policy.maxLength} characters: ${policy.allowedCharsHint}.`
      : available === false
        ? `@${username} is taken. Try another.`
        : null
    : null;
  const fieldHint = checking
    ? 'Checking…'
    : available && valid
      ? `@${username} is free. It's yours if you want it.`
      : 'You can share it instead of your number.';

  return (
    <SignupStep
      step="username"
      title="Pick your @username"
      subtitle={`Friends can send you money with it, like @${suggestions[0] ?? 'yourname'}.`}
      footer={
        <AuthButton
          label={fromReview ? 'Save' : 'Continue'}
          onPress={handleContinue}
          loading={checking}
          disabled={!valid || available !== true}
        />
      }
    >
      <FormField
        label="Username"
        icon="at"
        placeholder="yourname"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={handleContinue}
        value={username}
        onChangeText={setInput}
        error={fieldError}
        hint={fieldError ? undefined : fieldHint}
        right={
          checking ? (
            <ActivityIndicator size="small" color={colors.primaryLight} />
          ) : available === true && valid ? (
            <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" />
          ) : available === false ? (
            <AppIcon name="closeCircle" size={20} color={colors.danger} weight="fill" />
          ) : undefined
        }
      />

      {suggestions.length > 0 ? (
        <>
          <Text style={styles.ideasTitle}>Ideas for you</Text>
          <View style={styles.chips}>
            {suggestions.map((item) => {
              const selected = username === item;
              return (
                <Pressable
                  key={item}
                  style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}
                  onPress={() => setInput(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>@{item}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <AuthError message={error} />
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    pressed: {
      opacity: 0.8,
    },
    ideasTitle: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      marginLeft: 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    chip: {
      paddingHorizontal: spacing.m,
      height: 38,
      borderRadius: radius.max,
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipSelected: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.body,
    },
    chipTextSelected: {
      color: colors.primaryLight,
    },
  });
