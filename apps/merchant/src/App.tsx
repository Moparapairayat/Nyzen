import 'react-native-gesture-handler';
import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  AuthProvider,
  RootNavigator,
  MerchantStack,
  queryClient,
} from '@nyzen/mobile-shared';

export default function App() {
  const GestureRoot = GestureHandlerRootView as unknown as React.ComponentType<any>;

  return (
    <GestureRoot style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider
            children={
              <>
                <RootNavigator AppStack={MerchantStack} />
                <StatusBar style="dark" />
              </>
            }
          />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureRoot>
  );
}
