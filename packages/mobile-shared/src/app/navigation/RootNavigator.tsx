import React, { useEffect } from 'react';
import { Linking } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../providers/AuthProvider';
import { AuthStack } from './AuthStack';
import { SplashScreen } from '../../features/system/screens/SplashScreen';
import { flushNotificationLink, navigationRef, openWebLink } from './notificationLinks';
import { AppLockHost } from '../../ui/AppLockHost';
import { FingerprintOfferHost } from '../../ui/FingerprintOfferHost';

const Stack = createNativeStackNavigator();

type RootNavigatorProps = {
  AppStack: React.ComponentType;
};

// Root navigator gates auth and app routing.
export function RootNavigator({ AppStack }: RootNavigatorProps) {
  const { status } = useAuth();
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
    <NavigationContainerAny ref={navigationRef} onReady={flushNotificationLink} onStateChange={flushNotificationLink}>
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
