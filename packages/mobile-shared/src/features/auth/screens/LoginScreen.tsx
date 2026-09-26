import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { BrandWordmark } from '../../../ui/BrandWordmark';
import { fonts } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { SocialSignIn } from '../components/SocialSignIn';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { DeviceKeyGone, deviceKey } from '../../../lib/storage/deviceKey';
import { isDemoMode } from '../../../demo/demoFetch';

/** The same night as the onboarding and the splash: signing in reads as one continuous place. */
const NIGHT = '#021A17';
const INK = '#EEF5F3';
const SOFT = 'rgba(238,245,243,0.64)';
const MUTED = 'rgba(238,245,243,0.42)';
const FIELD = 'rgba(255,255,255,0.05)';
const LINE = 'rgba(255,255,255,0.1)';
const MINT = '#6EE7C8';
const DANGER = '#FF8A8A';

function getErrorMessage(error: unknown, fallback = 'Login failed. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

/** A labelled input on the night: quiet until focused, then outlined in mint. */
function Field({
  label,
  trailing,
  inputRef,
  ...input
}: React.ComponentProps<typeof TextInput> & { label: string; trailing?: React.ReactNode; inputRef?: React.Ref<TextInput> }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.inputWrap, focused && styles.inputFocused]}>
        <TextInput
          ref={inputRef}
          placeholderTextColor={MUTED}
          selectionColor={MINT}
          style={styles.input}
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
        {trailing}
      </View>
    </View>
  );
}

/**
 * Logging in. Someone who turned on fingerprint here is greeted by name and signs in with one
 * touch; everyone else gets two quiet fields, one clear button, and Google (or Apple) beneath.
 */
export function LoginScreen() {
  const { signIn } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInput>(null);
  const [email, setEmail] = useState(isDemoMode ? 'demo@nyzen.app' : '');
  const [password, setPassword] = useState(isDemoMode ? 'demo1234' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);
  const [savedName, setSavedName] = useState('');

  // Greet the owner of this phone's fingerprint key, and ask for the touch straight away, once.
  const asked = useRef(false);
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [supported, note] = await Promise.all([deviceKey.isSupported(), deviceKey.note()]);
      if (!mounted || !supported || !note) return;
      setBiometricReady(true);
      setSavedName(note.firstName);
      if (!asked.current && !isDemoMode) {
        asked.current = true;
        void handleBiometricLogin();
      }
    })().catch(() => undefined);
    return () => {
      mounted = false;
    };
    // The handler reads only refs and setters; running this once, on arrival, is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogin = async () => {
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address.');
      return;
    }
    if (!password.trim()) {
      setError('Enter your password.');
      return;
    }
    setIsSending(true);
    try {
      const response = await authService.loginV2({
        email: trimmedEmail,
        password,
      });
      const token = response.data?.access_token;
      const refreshToken = (response.data as any)?.refresh_token as string | undefined;
      const tokenType = response.data?.token_type as string | undefined;
      const user = response.data?.user as Record<string, any> | undefined;
      if (!token || !user) {
        throw new Error('Invalid login response');
      }

      const userRole = (user.role as 'user' | 'merchant') ?? 'user';
      await signIn(
        {
          token,
          refreshToken,
          tokenType,
          user: {
            ...user,
            balance: user.balance ?? user.wallet?.balance ?? 0,
            role: userRole,
          },
          role: userRole,
        },
        'ready',
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  const handleBiometricLogin = async () => {
    if (isSending) return;
    setError('');
    let unlocked: { deviceId: string; secret: string };
    try {
      unlocked = await deviceKey.unlock('Log in to NyZen');
    } catch (err) {
      if (err instanceof DeviceKeyGone) {
        setBiometricReady(false);
        setError('Fingerprints on this phone changed, so fingerprint login is off. Log in with your password to turn it on again.');
      }
      // A closed sheet leaves the card there to try again.
      return;
    }

    setIsSending(true);
    try {
      const response = await authService.biometricLogin({ device_id: unlocked.deviceId, secret: unlocked.secret });
      const token = response.data?.access_token;
      const user = response.data?.user as Record<string, any> | undefined;
      if (!token || !user) throw new Error('Invalid login response');
      const userRole = (user.role as 'user' | 'merchant') ?? 'user';
      await signIn(
        {
          token,
          tokenType: response.data?.token_type as string | undefined,
          user: { ...user, balance: user.balance ?? user.wallet?.balance ?? 0, role: userRole },
          role: userRole,
        },
        'ready',
      );
    } catch (err) {
      // The server no longer knows this phone: removed in Security, or the password changed.
      if (Number((err as any)?.response?.status) === 422) {
        await deviceKey.forgetLocally();
        setBiometricReady(false);
        setError('Fingerprint login was turned off for this phone. Log in with your password to turn it on again.');
      } else {
        setError(getErrorMessage(err, 'Fingerprint login didn’t work. Please log in with your password.'));
      }
    } finally {
      setIsSending(false);
    }
  };

  const canSubmit = Boolean(email.trim() && password) && !isSending;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NIGHT} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              style={({ pressed }) => [styles.back, pressed && styles.pressedSoft]}
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('OnboardScreen'))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <AppIcon name="arrowLeft" size={20} color={INK} />
            </Pressable>
            <BrandWordmark size={14} />
            <View style={styles.back} />
          </View>

          <Text style={styles.title} accessibilityRole="header">
            Log in
          </Text>
          <Text style={styles.subtitle}>Good to see you again.</Text>

          {isDemoMode ? (
            <View style={styles.note}>
              <AppIcon name="info" size={15} color={MINT} />
              <Text style={styles.noteText}>Demo mode: any email and password will sign you in.</Text>
            </View>
          ) : null}

          {biometricReady ? (
            <Pressable
              style={({ pressed }) => [styles.quick, pressed && styles.pressedSoft]}
              onPress={() => void handleBiometricLogin()}
              disabled={isSending}
              accessibilityRole="button"
              accessibilityLabel={savedName ? `Continue as ${savedName} with fingerprint` : 'Log in with fingerprint'}
            >
              <View style={styles.quickIcon}>
                <AppIcon name="fingerprint" size={24} color={MINT} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.quickTitle}>{savedName ? `Continue as ${savedName}` : 'Use your fingerprint'}</Text>
                <Text style={styles.quickMeta}>Touch the sensor to log in</Text>
              </View>
              <AppIcon name="chevronRight" size={18} color={MUTED} />
            </Pressable>
          ) : null}

          <View style={styles.form}>
            <Field
              label="Email"
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                if (error) setError('');
              }}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <Field
              label="Password"
              inputRef={passwordRef}
              placeholder="Your password"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (error) setError('');
              }}
              onSubmitEditing={() => void handleLogin()}
              trailing={
                <Pressable
                  onPress={() => setShowPassword((previous) => !previous)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Text style={styles.show}>{showPassword ? 'Hide' : 'Show'}</Text>
                </Pressable>
              }
            />
            <Pressable
              style={styles.forgot}
              onPress={() => navigation.navigate('ForgotPasswordScreen', { email })}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>
          </View>

          {error ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <AppIcon name="alertCircle" size={16} color={DANGER} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={({ pressed }) => [styles.primary, !canSubmit && styles.primaryIdle, pressed && canSubmit && styles.pressed]}
            onPress={() => void handleLogin()}
            disabled={isSending}
            accessibilityRole="button"
            accessibilityState={{ busy: isSending }}
          >
            {isSending ? (
              <ActivityIndicator color={NIGHT} />
            ) : (
              <Text style={[styles.primaryText, !canSubmit && styles.primaryTextIdle]}>Log in</Text>
            )}
          </Pressable>

          <View style={styles.social}>
            <SocialSignIn onError={setError} disabled={isSending} tone="dark" />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>New to NyZen?</Text>
            <Pressable onPress={() => navigation.navigate('RegisterScreen')} hitSlop={8} accessibilityRole="button">
              <Text style={styles.footerLink}>Create an account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: NIGHT,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 28,
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.9,
    color: INK,
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: SOFT,
  },
  note: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(110,231,200,0.07)',
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: SOFT,
  },
  quick: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(110,231,200,0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(110,231,200,0.3)',
  },
  quickIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(110,231,200,0.12)',
  },
  quickTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: INK,
  },
  quickMeta: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: MUTED,
  },
  form: {
    marginTop: 28,
    gap: 18,
  },
  field: {
    gap: 8,
  },
  fieldLabel: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: SOFT,
  },
  inputWrap: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: FIELD,
    borderWidth: 1,
    borderColor: LINE,
  },
  inputFocused: {
    borderColor: MINT,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  input: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: INK,
  },
  show: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: MINT,
  },
  forgot: {
    alignSelf: 'flex-end',
    marginTop: -6,
  },
  forgotText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: SOFT,
  },
  error: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,138,138,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,138,138,0.3)',
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: DANGER,
  },
  primary: {
    marginTop: 24,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  // Until both fields are filled: a quiet outline of the button, not a greyed-out white one.
  primaryIdle: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  primaryTextIdle: {
    color: MUTED,
  },
  primaryText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: NIGHT,
  },
  social: {
    marginTop: 12,
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 28,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: 14.5,
    color: SOFT,
  },
  footerLink: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: MINT,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  pressedSoft: {
    opacity: 0.7,
  },
});
