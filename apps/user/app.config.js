module.exports = () => {
  const profile = process.env.EAS_BUILD_PROFILE;
  const isDevClient = profile === 'development';
  const oneSignalMode = profile === 'production' ? 'production' : 'development';
  const basePlugins = [
    [
      'expo-splash-screen',
      {
        backgroundColor: '#021A17',
        image: './assets/splash-wordmark.png',
        resizeMode: 'contain',
        imageWidth: 170,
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
      'expo-location',
      {
        locationWhenInUsePermission:
          'Allow NyZen to access your location to auto-select your country.',
      },
    ],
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
    version: '1.0.0',
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    splash: {
      image: './assets/splash-wordmark.png',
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
      permissions: ['CAMERA', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'READ_CONTACTS'],
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#FFFFFF',
      },
      predictiveBackGestureEnabled: false,
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: 'nyzen.one', pathPrefix: '/pay/' }],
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
