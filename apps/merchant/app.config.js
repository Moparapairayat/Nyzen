module.exports = () => {
  const profile = process.env.EAS_BUILD_PROFILE;
  const isDevClient = profile === 'development';
  const basePlugins = ['expo-camera'];
  const plugins = isDevClient ? ['expo-dev-client', ...basePlugins] : basePlugins;

  return {
    name: 'Nyzen Merchant',
    slug: 'nyzen-merchant',
    version: '1.0.0',
    orientation: 'default',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },
    ios: {
      supportsTablet: true,
    },
    android: {
      package: 'com.nyzen.merchant',
      permissions: ['CAMERA'],
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      predictiveBackGestureEnabled: false,
    },
    plugins,
    web: {
      favicon: './assets/favicon.png',
    },
  };
};
