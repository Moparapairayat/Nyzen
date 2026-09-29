import React, { useEffect, useMemo } from 'react';
import { Linking } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../providers/AuthProvider';
import { AuthStack } from './AuthStack';
import { SplashScreen } from '../../features/system/screens/SplashScreen';
import { flushNotificationLink, navigationRef, openWebLink } from './notificationLinks';
import { AppLockHost } from '../../ui/AppLockHost';
import { FingerprintOfferHost } from '../../ui/FingerprintOfferHost';
import { useTheme } from '../../lib/hooks/useTheme';

const Stack = createNativeStackNavigator();

type RootNavigatorProps = {
  AppStack: React.ComponentType;
};

// Root navigator gates auth and app routing.
export function RootNavigator({ AppStack }: RootNavigatorProps) {
  const { status } = useAuth();
  const { colors, isDark } = useTheme();
  // Screens slide over the theme's own background, never a white flash in dark mode.
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [colors, isDark]);
  const NavigationContainerAny = NavigationContainer as unknown as React.ComponentType<any>;

  // A nyzen.one link that opened the app, or arrived while it was open. It waits for sign-in.
  useEffect(() => {
    void Linking.getInitialURL()
      .then(openWebLink)
      .catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => openWebLink(url));
    return () => subscription.remove();
  }, []);

  return (
    <NavigationContainerAny ref={navigationRef} theme={navigationTheme} onReady={flushNotificationLink} onStateChange={flushNotificationLink}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {status === 'loading' && <Stack.Screen name="Splash" component={SplashScreen} />}
        {(status === 'signedOut' || status === 'pending') && <Stack.Screen name="Auth" component={AuthStack} />}
        {status === 'signedIn' && <Stack.Screen name="App" component={AppStack} />}
      </Stack.Navigator>
      {status === 'signedIn' ? <FingerprintOfferHost /> : null}
      {status === 'signedIn' ? <AppLockHost /> : null}
    </NavigationContainerAny>
  );
}
