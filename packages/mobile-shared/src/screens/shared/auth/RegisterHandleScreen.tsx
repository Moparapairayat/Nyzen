import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Chip, Screen, fonts, radius, spacing } from '../../../components/ui';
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
  initialUsername?: string;
  initialCountryDialCode?: string;
  initialMobileNumber?: string;
  draftStep?: string;
};

type UsernamePolicy = {
  minLength: number;
  maxLength: number;
  allowedCharsHint: string;
};

const DEFAULT_USERNAME_POLICY: UsernamePolicy = {
  minLength: 3,
  maxLength: 20,
  allowedCharsHint: 'letters, numbers, dot, underscore',
};

function getErrorMessage(error: unknown, fallback = 'Username check failed. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

function normalizeUsername(value: string, maxLength: number) {
  const trimmed = value.trim().replace(/^@+/, '').toLowerCase();
  return trimmed.replace(/[^a-z0-9._]/g, '').slice(0, maxLength);
}

function isUsernameValid(value: string, minLength: number, maxLength: number) {
  if (value.length < minLength || value.length > maxLength) return false;
  return /^[a-z][a-z0-9._]*$/.test(value);
}

function buildSuggestions(firstName: string, lastName: string, email: string, minLength: number, maxLength: number) {
  const first = normalizeUsername(firstName, maxLength);
  const last = normalizeUsername(lastName, maxLength);
  const emailBase = normalizeUsername(email.split('@')[0] ?? '', maxLength);

  const bases = [
    [first, last].filter(Boolean).join('.'),
    [first, last].filter(Boolean).join(''),
    [first, last].filter(Boolean).join('_'),
    emailBase,
  ]
    .filter(Boolean)
    .map((item) => (item.startsWith('u') || /^[a-z]/.test(item) ? item : `u${item}`))
    .map((item) => item.slice(0, maxLength))
    .filter((item, idx, arr) => arr.indexOf(item) === idx);

  const extras = bases
    .slice(0, 2)
    .flatMap((base) => [`${base}1`, `${base}01`])
    .map((item) => item.slice(0, maxLength));

  return [...bases, ...extras]
    .filter((item) => isUsernameValid(item, minLength, maxLength))
    .slice(0, 8);
}

export function RegisterHandleScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    firstName,
    lastName,
    email,
    password,
    registrationOtpToken,
    initialUsername,
    initialCountryDialCode,
    initialMobileNumber,
  } = (route.params ?? {}) as Params;

  const [policy, setPolicy] = useState<UsernamePolicy>(DEFAULT_USERNAME_POLICY);
  useEffect(() => {
    let active = true;

    authService
      .getUsernamePolicy()
      .then((response) => {
        if (!active) return;
        const minLength = Math.max(3, Math.min(20, Number(response.data?.min_length ?? 3)));
        const maxLength = Math.max(minLength, Math.min(30, Number(response.data?.max_length ?? 20)));
        const allowedCharsHint = String(response.data?.allowed_chars_hint ?? DEFAULT_USERNAME_POLICY.allowedCharsHint);

        setPolicy({
          minLength,
          maxLength,
          allowedCharsHint,
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const suggestions = useMemo(
    () => buildSuggestions(firstName ?? '', lastName ?? '', email ?? '', policy.minLength, policy.maxLength),
    [firstName, lastName, email, policy.maxLength, policy.minLength],
  );

  const exampleHandle = useMemo(() => {
    const base = normalizeUsername(firstName || 'yourname', policy.maxLength) || 'yourname';
    return `@${base}`;
  }, [firstName, policy.maxLength]);

  const [usernameInput, setUsernameInput] = useState(() => String(initialUsername ?? '').replace(/^@+/, ''));
  const normalizedUsername = useMemo(
    () => normalizeUsername(usernameInput, policy.maxLength),
    [policy.maxLength, usernameInput],
  );
  const valid = useMemo(
    () => isUsernameValid(normalizedUsername, policy.minLength, policy.maxLength),
    [normalizedUsername, policy.maxLength, policy.minLength],
  );

  const [isChecking, setIsChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    setAvailable(null);
    if (!valid) return undefined;

    let active = true;
    setIsChecking(true);
    const timer = setTimeout(async () => {
      try {
        const response = await authService.checkUsername({ username: normalizedUsername });
        if (!active) return;
        setAvailable(Boolean(response.data?.available));
      } catch (err) {
        if (!active) return;
        setError(getErrorMessage(err));
        setAvailable(null);
      } finally {
        if (active) setIsChecking(false);
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalizedUsername, valid]);

  const canContinue = valid && available === true && !isChecking;

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Choose Username"
        subtitle="This handle helps others send/request money to you."
        logoSource={userImages.logoIcon}
        flatLogo
      />

      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Your public handle</Text>
            <Text style={styles.cardSubtitle}>
              Pick something unique. You can share it like <Text style={styles.inlineStrong}>{exampleHandle}</Text>.
            </Text>
          </View>
          <View style={styles.cardBadge}>
            <Ionicons name="at-outline" size={16} color={colors.primary} />
          </View>
        </View>

        <Text style={styles.sectionLabel}>Username</Text>
        <View style={styles.handleRow}>
          <View style={styles.handlePrefix}>
            <Text style={styles.handlePrefixText}>@</Text>
          </View>
          <TextInput
            style={styles.handleInput}
            placeholder="username"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            value={normalizedUsername}
            onChangeText={setUsernameInput}
          />
          <View style={styles.statusIconWrap}>
            {isChecking ? (
              <Ionicons name="time-outline" size={16} color={colors.muted} />
            ) : available === true ? (
              <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            ) : available === false ? (
              <Ionicons name="close-circle" size={16} color={colors.danger} />
            ) : (
              <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
            )}
          </View>
        </View>

        {!normalizedUsername ? (
          <Text style={styles.helper}>
            Use {policy.minLength}-{policy.maxLength} characters: {policy.allowedCharsHint}.
          </Text>
        ) : !valid ? (
          <Text style={styles.helperError}>
            Username must start with a letter and be {policy.minLength}-{policy.maxLength} characters. Only{' '}
            {policy.allowedCharsHint}.
          </Text>
        ) : isChecking ? (
          <Text style={styles.helper}>Checking availability...</Text>
        ) : available === true ? (
          <Text style={styles.helperOk}>@{normalizedUsername} is available</Text>
        ) : available === false ? (
          <Text style={styles.helperError}>@{normalizedUsername} is already taken</Text>
        ) : null}

        {suggestions.length > 0 ? (
          <View style={styles.suggestionBlock}>
            <Text style={styles.sectionLabel}>Suggestions</Text>
            <View style={styles.chipRow}>
              {suggestions.map((item) => (
                <Chip
                  key={item}
                  label={`@${item}`}
                  selected={normalizedUsername === item}
                  onPress={() => setUsernameInput(item)}
                />
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}

  <Button
        label={isChecking ? 'Checking...' : 'Continue'}
        style={styles.primaryAction}
        onPress={() => {
          setError('');
          if (!email || !password || !registrationOtpToken) {
            setError('Registration data is missing. Please start again.');
            return;
          }
          // Best-effort: persist username so users can resume onboarding later.
          authService
            .updateRegisterDraft({
              registration_otp_token: registrationOtpToken,
              username: normalizedUsername,
            })
            .catch(() => undefined);
          navigation.navigate('RegisterContactScreen', {
            firstName,
            lastName,
            username: normalizedUsername,
            email,
            password,
            registrationOtpToken,
            initialCountryDialCode,
            initialMobileNumber,
          });
        }}
        disabled={!canContinue}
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
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    inlineStrong: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sectionLabel: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.muted,
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    handleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      overflow: 'hidden',
    },
    handlePrefix: {
      width: 44,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderRightWidth: 1,
      borderRightColor: colors.borderLight,
      paddingVertical: spacing.s + 4,
    },
    handlePrefixText: {
      fontFamily: fonts.bold,
      fontSize: 16,
      lineHeight: 22,
      color: colors.text,
    },
    handleInput: {
      flex: 1,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.text,
    },
    statusIconWrap: {
      width: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    helper: {
      marginTop: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    helperOk: {
      marginTop: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.success,
    },
    helperError: {
      marginTop: spacing.s,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.danger,
      lineHeight: 16,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    suggestionBlock: {
      marginTop: spacing.xs,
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
