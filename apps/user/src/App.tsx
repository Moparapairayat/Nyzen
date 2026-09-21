import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { View } from 'react-native';
import {
  applyLanguage,
  applyThemeMode,
  getLanguage,
  getThemeMode,
  getCurrency,
  resolveCurrency,
  resolveThemeMode,
  useCurrency,
  useTheme,
} from '@nyzen/mobile-shared';

export default function App() {
  const GestureRoot = GestureHandlerRootView as unknown as React.ComponentType<any>;
  const [shared, setShared] = useState<any | null>(null);
  const [bootScheme, setBootScheme] = useState<'light' | 'dark'>('light');
  useCurrency();
  const { isDark } = useTheme();
  const [fontsLoaded] = useFonts({
    'AlbertSans-Regular': require('../assets/fonts/AlbertSans/AlbertSans-Regular.ttf'),
    'AlbertSans-Bold': require('../assets/fonts/AlbertSans/AlbertSans-Bold.ttf'),
    'AlbertSans-Light': require('../assets/fonts/AlbertSans/AlbertSans-Light.ttf'),
    'AlbertSans-Italic': require('../assets/fonts/AlbertSans/AlbertSans-Italic.ttf'),
  });

  useEffect(() => {
    let mounted = true;
    (async () => {
      const stored = await getThemeMode();
      const resolved = resolveThemeMode(stored ?? 'light');
      const storedCurrency = await getCurrency();
      const storedLanguage = await getLanguage();
      await applyThemeMode(stored ?? 'light');
      await applyLanguage(storedLanguage ?? 'en');
      (global as any).__nyzenCurrency = resolveCurrency(storedCurrency);
      if (!mounted) return;
      setBootScheme(resolved);
      setShared(require('@nyzen/mobile-shared'));
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (!fontsLoaded || !shared) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: bootScheme === 'dark' ? '#0B0F0D' : '#F7FAF8',
        }}
      />
    );
  }

  const { AuthProvider, RootNavigator, UserStack, queryClient } = shared;

  return (
    <GestureRoot style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <RootNavigator AppStack={UserStack} />
            <StatusBar style={isDark ? 'light' : 'dark'} />
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureRoot>
  );
}

