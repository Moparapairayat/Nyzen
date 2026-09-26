import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { authService, type CheckEmailData } from '../../../lib/api/auth';
import { registrationResumeStore } from '../../../lib/storage/registrationResumeStore';
import { AuthButton } from '../components/AuthButton';
import { AuthError, AuthLink } from '../components/AuthBits';
import { SignupStep } from '../components/SignupStep';
import { SocialSignIn } from '../components/SocialSignIn';
import { prefillFromDraft, signup, signupError, useSignupCountries } from '../signupFlow';

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

type EmailStatus = {
  available: boolean;
  draft: CheckEmailData['draft'];
  hasDraft: boolean;
  recoverable: boolean;
};

/** Sign-up, step 2: the email, checked as it's typed; an unfinished sign-up picks up here. */
export function RegisterEmailScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { countries } = useSignupCountries();
  const [email, setEmail] = useState(() => signup.get().email);
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');

  const trimmed = email.trim().toLowerCase();
  const valid = isEmail(trimmed);

  useEffect(() => {
    setStatus(null);
    if (!valid) {
      setChecking(false);
      return undefined;
    }
    let active = true;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const response = await authService.getRegisterDraftStatus({ email: trimmed });
        if (!active) return;
        const available = response.data?.available ?? true;
        const draft = response.data?.draft ?? null;
        setStatus({
          available,
          draft,
          hasDraft: available && Boolean(response.data?.draft_exists || draft),
          recoverable: Boolean(response.data?.recoverable_existing_account),
        });
      } catch {
        // If the check fails, let them carry on; the server checks again later.
        if (active) setStatus(null);
      } finally {
        if (active) setChecking(false);
      }
    }, 450);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [trimmed, valid]);

  const taken = status?.available === false;

  const handleStartOver = async () => {
    setError('');
    setResetting(true);
    try {
      await authService.resetRegisterDraft({ email: trimmed });
      await registrationResumeStore.clearForEmail(trimmed);
      signup.patch({ firstName: '', lastName: '', username: '', mobile: '' });
      setStatus((previous) => (previous ? { ...previous, draft: null, hasDraft: false } : previous));
    } catch (err) {
      setError(signupError(err, "We couldn't clear your earlier sign-up. Please try again."));
    } finally {
      setResetting(false);
    }
  };

  const handleContinue = async () => {
    if (!valid || taken || busy) return;
    setError('');
    setBusy(true);
    try {
      if (signup.get().email !== trimmed || signup.get().social) {
        // A different email starts a new sign-up; its verification can't carry over.
        signup.patch({ email: trimmed, token: '', requestId: '', social: null });
      }
      if (status?.hasDraft) prefillFromDraft(status.draft ?? null, countries);

      // Already confirmed this email a moment ago and came back? No need for another code.
      if (signup.get().token) {
        navigation.navigate('RegisterPasswordScreen');
        return;
      }

      // Verified on this phone a moment ago? Skip the code and carry on.
      const saved = status?.hasDraft ? await registrationResumeStore.getForEmail(trimmed) : null;
      if (saved?.verificationToken && saved.expiresAt > Date.now()) {
        signup.patch({ token: saved.verificationToken });
        navigation.navigate('RegisterPasswordScreen');
        return;
      }

      const current = signup.get();
      const response = await authService.startRegisterOtp({
        email: trimmed,
        ...(current.firstName ? { first_name: current.firstName } : {}),
        ...(current.lastName ? { last_name: current.lastName } : {}),
        ...(current.country?.dial_code ? { country: current.country.dial_code } : {}),
      });
      const data = response.data;
      if (!data?.request_id) throw new Error('No code was sent');
      signup.patch({
        requestId: data.request_id,
        resendInSeconds: data.resend_in_seconds ?? 30,
        expiresInSeconds: data.expires_in_seconds ?? 0,
        devCode: data.dev_codes?.email_otp ?? '',
      });
      navigation.navigate('RegisterOtpScreen');
    } catch (err) {
      setError(signupError(err, "We couldn't send a code to this email. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignupStep
      step="email"
      title="What's your email?"
      subtitle="We'll send you a code to confirm it's yours. You'll use it to log in."
      footer={
        <>
          <AuthButton
            label={status?.hasDraft ? 'Continue my sign-up' : 'Continue'}
            onPress={() => void handleContinue()}
            loading={busy}
            disabled={!valid || taken || resetting}
          />
          <SocialSignIn onError={setError} disabled={busy} />
        </>
      }
    >
      <FormField
        label="Email"
        icon="mail"
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        autoFocus
        returnKeyType="next"
        onSubmitEditing={() => void handleContinue()}
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (error) setError('');
        }}
        error={taken ? 'There is already a NyZen account with this email.' : null}
        right={
          checking ? (
            <ActivityIndicator size="small" color={colors.primaryLight} />
          ) : status?.available && valid ? (
            <AppIcon name="checkCircle" size={20} color={colors.success} weight="fill" />
          ) : undefined
        }
      />

      {taken ? (
        <AuthLink prefix="Is it yours?" label="Log in instead" onPress={() => navigation.navigate('LoginScreen')} />
      ) : null}

      {status?.hasDraft ? (
        <View style={styles.resume}>
          <View style={styles.resumeIcon}>
            <AppIcon name="play" size={16} color={colors.primaryLight} weight="fill" />
          </View>
          <View style={styles.flex}>
            <Text style={styles.resumeTitle}>Welcome back</Text>
            <Text style={styles.resumeBody}>
              We saved what you entered last time. Confirm your email to pick up where you left off.
            </Text>
            <Pressable
              onPress={() => void handleStartOver()}
              disabled={resetting}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.startOver}>{resetting ? 'Starting over…' : 'Start over instead'}</Text>
            </Pressable>
          </View>
        </View>
      ) : status?.recoverable ? (
        <View style={styles.resume}>
          <View style={styles.resumeIcon}>
            <AppIcon name="info" size={16} color={colors.primaryLight} />
          </View>
          <Text style={[styles.resumeBody, styles.flex]}>
            We found your earlier details. Use the same password to finish setting up.
          </Text>
        </View>
      ) : null}

      <AuthError message={error} />
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    resume: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s + 4,
      padding: spacing.m - 2,
      borderRadius: radius.xl,
      backgroundColor: colors.primarySoft,
    },
    resumeIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(94,220,196,0.16)',
    },
    resumeTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    resumeBody: {
      marginTop: 2,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    startOver: {
      marginTop: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
  });
