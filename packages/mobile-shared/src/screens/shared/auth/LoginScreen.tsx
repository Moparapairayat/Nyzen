import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen, fonts, spacing } from '../../../components/ui';
import { useAuth } from '../../../auth/AuthProvider';
import { AuthHero } from './AuthHero';
import { userImages } from '../../../media/userImages';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { canUseBiometrics, promptBiometric } from '../../../services/biometrics';
import { biometricStore } from '../../../services/biometricStore';
import { useTheme } from '../../../hooks/useTheme';
import { isDemoMode } from '../../../services/demo/demoFetch';

const loginHeroLogo = require('../../../../assets/images/branding/nyzen-mark.png');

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
  const { height, width } = useWindowDimensions();
  // Keep the design consistent on larger phones, but switch to a compact layout on
  // narrower/shorter devices (e.g., 360dp wide Android phones) so the CTA stays visible.
  const isCompact = height < 760 || (width <= 360 && height < 820);
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [email, setEmail] = useState(isDemoMode ? 'demo@nyzen.app' : '');
  const [password, setPassword] = useState(isDemoMode ? 'demo1234' : '');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleLogin = async () => {
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email is required.');
      return;
    }
    if (!password.trim()) {
      setError('Password is required.');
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
      setError('Biometric is not available on this device.');
      return;
    }
    const biometricState = await biometricStore.get();
    if (!biometricState.enabled || !biometricState.session) {
      setError('Biometric login is not enabled yet.');
      return;
    }
    const result = await promptBiometric('Sign in with fingerprint');
    if (!result.success) {
      setError('Biometric authentication failed.');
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
              balance:
                checkedUser.balance ??
                checkedUser.wallet?.balance ??
                (storedSession.user as any)?.balance ??
                0,
              role: userRole,
            },
          };
        }
      } catch {
        const refreshToken = String(storedSession.refreshToken ?? '').trim();
        if (!refreshToken) {
          throw new Error('Biometric session expired. Please sign in with email and password once.');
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
      setError(getErrorMessage(err, 'Biometric login failed. Please login with password.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Screen scroll={false} contentStyle={styles.screen}>
      <AuthHero
        title="Welcome to NyZen"
        subtitle="Sign in to continue your secure wallet experience."
        compact={isCompact}
        logoSource={loginHeroLogo}
      />

      <View style={styles.body}>
        <Text style={styles.sectionTitle}>Sign in</Text>
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardTitle}>NyZen secure sign in</Text>
              <Text style={styles.cardSubtitle}>Use your registered email and password.</Text>
            </View>
            <View style={styles.cardBadge}>
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
            </View>
          </View>

          {isDemoMode ? (
            <Text style={styles.demoNote}>
              Demo mode: no backend needed. Any email and password will sign in.
            </Text>
          ) : null}

          <Input
            label="Email"
            placeholder="you@example.com"
            keyboardType="email-address"
            dense={isCompact}
            value={email}
            onChangeText={setEmail}
          />
          <Input
            label="Password"
            placeholder="Enter your password"
            secureTextEntry
            dense={isCompact}
            value={password}
            onChangeText={setPassword}
          />

          <View style={styles.inlineRow}>
            <Pressable onPress={() => navigation.navigate('ForgotPasswordScreen', { email })}>
              <Text style={styles.linkText}>Forgot password?</Text>
            </Pressable>
            <Pressable
              style={styles.biometricIconButton}
              onPress={handleBiometricLogin}
              accessibilityLabel="Biometric sign in"
            >
              <Ionicons name="finger-print" size={20} color={colors.primary} />
            </Pressable>
          </View>
        </Card>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          label={isSending ? 'Signing in...' : 'Login'}
          onPress={handleLogin}
          disabled={isSending}
          style={styles.primaryAction}
        />

        <View style={styles.footerRow}>
          <Text style={styles.footerText}>New here?</Text>
          <Pressable onPress={() => navigation.navigate('RegisterScreen')}>
            <Text style={styles.footerLink}>Create account</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    screen: {
      paddingHorizontal: 0,
      paddingTop: 0,
      paddingBottom: spacing.m,
      flex: 1,
    },
    body: {
      padding: spacing.m,
      flex: 1,
      justifyContent: 'space-between',
      rowGap: spacing.s,
    },
    sectionTitle: {
      fontSize: 18,
      lineHeight: 24,
      fontFamily: fonts.bold,
      color: colors.text,
      marginBottom: spacing.s,
      textAlign: 'left',
    },
    card: {
      marginBottom: spacing.m,
      padding: spacing.m,
    },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.m,
      marginBottom: spacing.s,
      position: 'relative',
      paddingRight: 44,
    },
    cardHeaderText: {
      flex: 1,
      minWidth: 0,
    },
    cardBadge: {
      width: 34,
      height: 34,
      borderRadius: 12,
      position: 'absolute',
      right: 0,
      top: 0,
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
      marginBottom: spacing.s,
    },
    inlineRow: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    linkText: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    biometricIconButton: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    demoNote: {
      color: colors.primary,
      fontFamily: fonts.regular,
      marginBottom: spacing.s,
    },
    error: {
      color: colors.danger,
      fontFamily: fonts.regular,
      marginBottom: spacing.s,
    },
    primaryAction: {
      width: '100%',
      marginTop: spacing.xs,
    },
    footerRow: {
      marginTop: spacing.s,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    footerText: {
      fontFamily: fonts.regular,
      color: colors.body,
    },
    footerLink: {
      fontFamily: fonts.bold,
      color: colors.primary,
    },
  });
