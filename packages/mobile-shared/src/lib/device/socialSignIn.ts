import { Platform } from 'react-native';

/**
 * Signing in with Google or Apple on the phone. Both need native code: an app build made before
 * they were added doesn't have it, so they are loaded only if present and simply don't appear
 * otherwise, rather than crashing the sign-in screens.
 */

export type SocialProvider = 'google' | 'apple';

export type SocialCredential = {
  provider: SocialProvider;
  idToken: string;
  /** Apple hands over the name once, on the first sign-in, and never in the token. */
  firstName?: string;
  lastName?: string;
};

/** The person closed the Google or Apple sheet: not an error, just nothing to do. */
export class SocialSignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.');
  }
}

let google: any = null;
try {
  google = require('@react-native-google-signin/google-signin');
} catch {
  google = null;
}

let apple: any = null;
if (Platform.OS === 'ios') {
  try {
    apple = require('expo-apple-authentication');
  } catch {
    apple = null;
  }
}

/** The Google OAuth "web" client id: the audience of the token the backend checks. */
const GOOGLE_WEB_CLIENT_ID = String(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();

let googleConfigured = false;
function googleSignin() {
  const client = google?.GoogleSignin;
  if (!client || !GOOGLE_WEB_CLIENT_ID) return null;
  if (!googleConfigured) {
    client.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, scopes: ['email', 'profile'] });
    googleConfigured = true;
  }
  return client;
}

/** Which providers this build and this phone can offer. */
export async function availableSocialProviders(): Promise<SocialProvider[]> {
  const providers: SocialProvider[] = [];
  try {
    if (googleSignin()) providers.push('google');
  } catch {
    // The JavaScript is there but the native module isn't: an older build.
  }
  try {
    if (apple && (await apple.isAvailableAsync())) providers.push('apple');
  } catch {
    // Same: no native module in this build.
  }
  return providers;
}

export async function signInWithProvider(provider: SocialProvider): Promise<SocialCredential> {
  if (provider === 'google') {
    const client = googleSignin();
    if (!client) throw new Error('Google sign-in isn’t available in this version of the app.');
    await client.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Always offer the account chooser, so someone with two Google accounts can pick.
    await client.signOut().catch(() => undefined);
    let result: any;
    try {
      result = await client.signIn();
    } catch (error: any) {
      if (String(error?.code) === String(google?.statusCodes?.SIGN_IN_CANCELLED)) throw new SocialSignInCancelled();
      throw error;
    }
    if (result?.type === 'cancelled') throw new SocialSignInCancelled();
    const idToken = result?.data?.idToken ?? result?.idToken;
    if (!idToken) throw new Error('Google didn’t confirm the sign-in. Please try again.');
    return {
      provider,
      idToken,
      firstName: result?.data?.user?.givenName ?? undefined,
      lastName: result?.data?.user?.familyName ?? undefined,
    };
  }

  if (!apple) throw new Error('Sign in with Apple isn’t available on this phone.');
  try {
    const credential = await apple.signInAsync({
      requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
    });
    if (!credential?.identityToken) throw new Error('Apple didn’t confirm the sign-in. Please try again.');
    return {
      provider,
      idToken: credential.identityToken,
      firstName: credential.fullName?.givenName ?? undefined,
      lastName: credential.fullName?.familyName ?? undefined,
    };
  } catch (error: any) {
    if (error?.code === 'ERR_REQUEST_CANCELED') throw new SocialSignInCancelled();
    throw error;
  }
}
