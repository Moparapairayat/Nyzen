module.exports = () => {
  const profile = process.env.EAS_BUILD_PROFILE;
  const isDevClient = profile === 'development';
  const oneSignalMode = profile === 'production' ? 'production' : 'development';
  const basePlugins = [
    [
      'expo-splash-screen',
      {
        // The NyZen mark alone on the night: Android 12+ shows it in a round window, so it sits
        // well inside it; the in-app splash then carries on with the wordmark on the same night.
        backgroundColor: '#021A17',
        image: './assets/splash-mark.png',
        resizeMode: 'contain',
        imageWidth: 200,
      },
    ],
    [
      'onesignal-expo-plugin',
      {
        mode: oneSignalMode,
      },
    ],
    'expo-camera',
    'expo-asset',
    // Adds the Didit Maven repository the KYC SDK's native library is published to.
    '@didit-protocol/sdk-react-native',
    [
      'expo-contacts',
      {
        contactsPermission:
          'Allow NyZen to access your contacts so you can quickly select recipients.',
      },
    ],
  ];
  // Google sign-in. iOS needs the reversed iOS client id as a URL scheme; Android needs only the
  // app's signing fingerprint registered with Google.
  const googleIosScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
  basePlugins.push(
    googleIosScheme
      ? ['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosScheme }]
      : '@react-native-google-signin/google-signin',
    'expo-apple-authentication',
  );
  const plugins = isDevClient ? [...basePlugins, 'expo-dev-client'] : basePlugins;

  return {
    name: 'NyZen',
    slug: 'nyzen-user',
    scheme: 'nyzen',
    version: '1.0.2',
    orientation: 'default',
    icon: './assets/icon.png',
    // Light, dark or the phone's: the app applies the choice from Preferences at runtime.
    userInterfaceStyle: 'automatic',
    splash: {
      image: './assets/splash-mark.png',
      resizeMode: 'contain',
      backgroundColor: '#021A17',
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.nyzen.user',
      // nyzen.one links (payment links) open the app; the site serves the matching file.
      associatedDomains: ['applinks:nyzen.one'],
      usesAppleSignIn: true,
    },
    android: {
      package: 'com.nyzen.user',
      versionCode: 3,
      permissions: ['CAMERA', 'READ_CONTACTS'],
      // A money app's data stays on the phone: no copies in Google Drive backups.
      allowBackup: false,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundImage: './assets/adaptive-icon-background.png',
        // Android 13+ themed icons, tinted to match the wallpaper.
        monochromeImage: './assets/adaptive-icon-monochrome.png',
        backgroundColor: '#00A067',
      },
      predictiveBackGestureEnabled: false,
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            { scheme: 'https', host: 'nyzen.one', pathPrefix: '/pay/' },
            // The buttons in NyZen emails.
            { scheme: 'https', host: 'nyzen.one', pathPrefix: '/open/' },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    plugins,
    web: {
      bundler: 'metro',
      favicon: './assets/favicon.png',
    },
    extra: {
      oneSignalAppId: process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID || '',
      eas: {
        projectId: '6dd440ed-e1fb-4cc1-8049-024ad3060902',
      },
    },
  };
};
