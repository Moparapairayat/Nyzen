import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { FormField, Screen, fonts, radius, spacing } from '../../../ui';
import { useAuth } from '../../../app/providers/AuthProvider';
import { AuthHeader } from '../components/AuthHeader';
import { AuthButton } from '../components/AuthButton';
import { SocialSignIn } from '../components/SocialSignIn';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import { canUseBiometrics, promptBiometric } from '../../../lib/device/biometrics';
import { biometricStore } from '../../../lib/storage/biometricStore';
import { useTheme } from '../../../lib/hooks/useTheme';
import { isDemoMode } from '../../../demo/demoFetch';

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

export function LoginScreen() {
  const { signIn } = useAuth();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [email, setEmail] = useState(isDemoMode ? 'demo@nyzen.app' : '');
  const [password, setPassword] = useState(isDemoMode ? 'demo1234' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);

  // Offer fingerprint only when this phone has a saved session for it.
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [available, state] = await Promise.all([canUseBiometrics(), biometricStore.get()]);
      if (mounted) setBiometricReady(Boolean(available && state.enabled && state.session));
    })().catch(() => undefined);
    return () => {
      mounted = false;
    };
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
    const available = await canUseBiometrics();
    if (!available) {
      setError('Fingerprint is not available on this phone.');
      return;
    }
    const biometricState = await biometricStore.get();
    if (!biometricState.enabled || !biometricState.session) {
      setError('Fingerprint login is not turned on yet.');
      return;
    }
    const result = await promptBiometric('Log in to NyZen');
    if (!result.success) {
      setError('Fingerprint check failed. Try again or use your password.');
      return;
    }

    setIsSending(true);
    try {
      const storedSession = biometricState.session;
      let resolvedSession = storedSession;

      try {
        const tokenCheck = await authService.checkTokenV2(storedSession.token);
        const checkedUser = tokenCheck.data?.user as Record<string, any> | undefined;
        if (checkedUser) {
          const userRole = (checkedUser.role as 'user' | 'merchant') ?? storedSession.role ?? 'user';
          resolvedSession = {
            ...storedSession,
            role: userRole,
            user: {
              ...storedSession.user,
              ...checkedUser,
              balance: checkedUser.balance ?? checkedUser.wallet?.balance ?? (storedSession.user as any)?.balance ?? 0,
              role: userRole,
            },
          };
        }
      } catch {
        const refreshToken = String(storedSession.refreshToken ?? '').trim();
        if (!refreshToken) {
          throw new Error('Your fingerprint session has expired. Log in with your password once.');
        }
        const refreshed = await authService.refreshSession({ refresh_token: refreshToken });
        const token = refreshed.data?.access_token;
        const tokenType = (refreshed.data as any)?.token_type as string | undefined;
        const user = refreshed.data?.user as Record<string, any> | undefined;
        if (!token || !user) {
          throw new Error('Could not refresh biometric session.');
        }
        const userRole = (user.role as 'user' | 'merchant') ?? storedSession.role ?? 'user';
        resolvedSession = {
          ...storedSession,
          token,
          tokenType,
          role: userRole,
          user: {
            ...storedSession.user,
            ...user,
            balance: user.balance ?? user.wallet?.balance ?? (storedSession.user as any)?.balance ?? 0,
            role: userRole,
          },
        };
      }

      await signIn(resolvedSession, 'ready');
    } catch (err) {
      setError(getErrorMessage(err, 'Fingerprint login failed. Please log in with your password.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader title="Welcome back" subtitle="Log in to your NyZen account." />

      {isDemoMode ? (
        <View style={styles.demoNote}>
          <AppIcon name="info" size={16} color={colors.primaryLight} />
          <Text style={styles.demoText}>Demo mode: any email and password will sign you in.</Text>
        </View>
      ) : null}

      <FormField
        label="Email"
        icon="mail"
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        value={email}
        onChangeText={setEmail}
        returnKeyType="next"
      />
      <FormField
        label="Password"
        icon="lock"
        placeholder="Your password"
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        value={password}
        onChangeText={setPassword}
        returnKeyType="go"
        onSubmitEditing={() => void handleLogin()}
        right={
          <Pressable
            onPress={() => setShowPassword((previous) => !previous)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <AppIcon name={showPassword ? 'eyeOff' : 'eye'} size={20} color={colors.muted} />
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

      {error ? (
        <View style={styles.errorBanner}>
          <AppIcon name="alertCircle" size={18} color={colors.danger} weight="fill" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <AuthButton label="Log in" onPress={() => void handleLogin()} loading={isSending} />
        {biometricReady ? (
          <AuthButton
            label="Log in with fingerprint"
            variant="glass"
            icon="fingerprint"
            onPress={() => void handleBiometricLogin()}
            disabled={isSending}
          />
        ) : null}
        <SocialSignIn onError={setError} disabled={isSending} />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>New to NyZen?</Text>
        <Pressable onPress={() => navigation.navigate('RegisterScreen')} hitSlop={8} accessibilityRole="button">
          <Text style={styles.footerLink}>Create an account</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      flexGrow: 1,
      paddingBottom: spacing.l,
    },
    demoNote: {
      marginBottom: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: colors.primarySoft,
    },
    demoText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    forgot: {
      alignSelf: 'flex-end',
      marginTop: -spacing.xs,
    },
    forgotText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
    errorBanner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: 'rgba(248,113,113,0.12)',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.danger,
    },
    actions: {
      marginTop: spacing.l,
      gap: spacing.s + 4,
    },
    footer: {
      marginTop: 'auto',
      paddingTop: spacing.xl,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 6,
    },
    footerText: {
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footerLink: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.primaryLight,
    },
  });
