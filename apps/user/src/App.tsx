import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { Pressable, Text, View } from 'react-native';
import {
  ErrorBoundary,
  applyThemeMode,
  getThemeMode,
  getCurrency,
  resolveCurrency,
  resolveThemeMode,
  useCurrency,
  useTheme,
} from '@nyzen/mobile-shared';

// Last line of defence: an error outside any screen (a provider, the navigator) still
// shows a way back instead of a blank app. It uses no theme or fonts, as those may be
// what failed.
function AppCrashed({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#021A17', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '700', textAlign: 'center' }}>Something went wrong</Text>
      <Text style={{ color: '#B7CCC8', fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' }}>
        NyZen hit a problem. Try again, or close and reopen the app.
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={{ marginTop: 24, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 999, backgroundColor: '#FFFFFF' }}
      >
        <Text style={{ color: '#021A17', fontSize: 15, fontWeight: '700' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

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
      // First run follows the phone; a choice made in Preferences sticks after that.
      const resolved = resolveThemeMode(stored ?? 'system');
      const storedCurrency = await getCurrency();
      await applyThemeMode(stored ?? 'system');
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
          backgroundColor: bootScheme === 'dark' ? '#071214' : '#F4F7F6',
        }}
      />
    );
  }

  const { AuthProvider, RootNavigator, UserStack, queryClient } = shared;

  return (
    <ErrorBoundary fallback={(reset: () => void) => <AppCrashed onRetry={reset} />}>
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
    </ErrorBoundary>
  );
}

