import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../../../app/providers/AuthProvider';
import { authService } from '../../../lib/api/auth';
import { extractApiErrorMessage } from '../../../lib/api/helpers';
import {
  SocialSignInCancelled,
  availableSocialProviders,
  signInWithProvider,
  type SocialProvider,
} from '../../../lib/device/socialSignIn';
import { fonts } from '../../../ui';
import { signup } from '../signupFlow';

function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <Path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </Svg>
  );
}

function AppleMark() {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24">
      <Path
        fill="#FFFFFF"
        d="M16.37 1.43c0 1.14-.49 2.27-1.18 3.08-.74.9-1.99 1.57-2.99 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.57-2.27 1.21-2.98.8-.94 2.14-1.64 3.25-1.68.03.13.05.28.05.43zm4.56 15.71c-.03.07-.46 1.58-1.52 3.12-.94 1.34-1.94 2.71-3.43 2.71-1.52 0-1.9-.88-3.63-.88-1.7 0-2.3.91-3.67.91-1.38 0-2.33-1.26-3.43-2.8-1.29-1.82-2.32-4.63-2.32-7.28 0-4.28 2.8-6.55 5.55-6.55 1.45 0 2.68.95 3.6.95.87 0 2.22-1.01 3.9-1.01.61 0 2.89.06 4.37 2.19-.13.09-2.38 1.37-2.38 4.19 0 3.26 2.85 4.42 2.96 4.45z"
      />
    </Svg>
  );
}

type SocialSignInProps = {
  /** Shows a problem where the screen shows its other errors; called with '' to clear it. */
  onError: (message: string) => void;
  disabled?: boolean;
  /**
   * Google's light button by default; its dark one (Google's own dark theme) where a white main
   * button sits just above, so the two don't compete.
   */
  tone?: 'light' | 'dark';
};

/**
 * "Continue with Google" and, on iPhone, "Continue with Apple", under an "or". A known person is
 * signed straight in. Someone new carries on signing up with their email already verified: the
 * country if it isn't chosen yet, then their phone number. No code, no password.
 */
export function SocialSignIn({ onError, disabled, tone = 'light' }: SocialSignInProps) {
  const navigation = useNavigation<any>();
  const { signIn } = useAuth();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [ready, setReady] = useState<SocialProvider[]>([]);

  useEffect(() => {
    let alive = true;
    void availableSocialProviders().then((providers) => alive && setReady(providers));
    return () => {
      alive = false;
    };
  }, []);

  // Google is offered everywhere; Apple only where Apple offers it (iPhone).
  const shown: SocialProvider[] = Platform.OS === 'ios' ? ['apple', 'google'] : ['google'];

  const run = async (provider: SocialProvider) => {
    if (busy) return;
    onError('');
    if (!ready.includes(provider)) {
      onError(
        provider === 'google'
          ? 'Google sign-in needs the latest version of NyZen. Update the app, or use your email for now.'
          : 'Sign in with Apple needs the latest version of NyZen. Update the app, or use your email for now.',
      );
      return;
    }
    setBusy(provider);
    try {
      const credential = await signInWithProvider(provider);
      const response = await authService.socialSignIn({
        provider,
        id_token: credential.idToken,
        first_name: credential.firstName,
        last_name: credential.lastName,
      });
      const result = (response as any)?.data ?? response;

      if (result.status === 'signed_in') {
        const { access_token: token, refresh_token: refreshToken, token_type: tokenType, user } = result.auth;
        if (!token || !user) throw new Error('Sign-in didn’t complete. Please try again.');
        const role = ((user as any).role as 'user' | 'merchant') ?? 'user';
        await signIn(
          { token, refreshToken, tokenType, user: { ...user, balance: (user as any).balance ?? 0, role }, role } as any,
          'ready',
        );
        return;
      }

      signup.patch({
        email: result.email,
        token: result.registrationToken,
        firstName: signup.get().firstName || result.firstName,
        lastName: signup.get().lastName || result.lastName,
        social: provider,
      });
      navigation.navigate(signup.get().country ? 'RegisterPhoneScreen' : 'RegisterScreen');
    } catch (error) {
      if (!(error instanceof SocialSignInCancelled)) {
        onError(extractApiErrorMessage(error, 'That didn’t work. Please try again.'));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.dividerRow} accessibilityElementsHidden>
        <View style={styles.rule} />
        <Text style={styles.or}>or</Text>
        <View style={styles.rule} />
      </View>
      {shown.map((provider) => {
        const isApple = provider === 'apple';
        const label = isApple ? 'Continue with Apple' : 'Continue with Google';
        return (
          <Pressable
            key={provider}
            style={({ pressed }) => [
              styles.button,
              isApple ? styles.apple : tone === 'dark' ? styles.googleDark : styles.google,
              (disabled || (busy && busy !== provider)) && styles.dim,
              pressed && styles.pressed,
            ]}
            onPress={() => void run(provider)}
            disabled={Boolean(disabled || busy)}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ busy: busy === provider }}
          >
            {busy === provider ? (
              <ActivityIndicator color={isApple || tone === 'dark' ? '#FFFFFF' : '#1F1F1F'} />
            ) : (
              <>
                {isApple ? <AppleMark /> : <GoogleMark />}
                <Text style={[styles.label, isApple || tone === 'dark' ? styles.appleLabel : styles.googleLabel]}>{label}</Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 4,
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(238,245,243,0.18)',
  },
  or: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: 'rgba(238,245,243,0.5)',
  },
  button: {
    height: 56,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  // Google's own light button; Apple's own black one with a hairline so it reads on the dark.
  google: {
    backgroundColor: '#FFFFFF',
  },
  googleDark: {
    backgroundColor: '#131314',
    borderWidth: 1,
    borderColor: '#8E918F',
  },
  apple: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  label: {
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  googleLabel: {
    color: '#1F1F1F',
  },
  appleLabel: {
    color: '#FFFFFF',
  },
  dim: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
  },
});
