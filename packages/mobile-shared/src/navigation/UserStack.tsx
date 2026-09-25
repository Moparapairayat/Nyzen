import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as UserScreens from '../screens/user';
import { screenErrorLayout } from '../components/ui/ErrorBoundary';

// Route names are derived from the screen module's exports, so adding a screen
// to screens/user/index.ts is all that is needed to register it.
export type UserRouteName = keyof typeof UserScreens;

const Stack = createNativeStackNavigator();

// react-navigation's Screen prop type does not declare React's `key`, so the
// element is created through a loosely typed alias.
const Screen = Stack.Screen as unknown as React.ComponentType<{
  key: string;
  name: string;
  component: React.ComponentType<any>;
}>;

const isScreenComponent = (value: unknown): value is React.ComponentType<any> =>
  typeof value === 'function' ||
  (typeof value === 'object' && value !== null && '$$typeof' in (value as object));

// Only component exports become routes; anything else in the barrel is ignored
// rather than mounted as a crashing screen.
const routes = (Object.entries(UserScreens) as Array<[string, unknown]>)
  .filter((entry): entry is [string, React.ComponentType<any>] => isScreenComponent(entry[1]))
  .sort(([a], [b]) => a.localeCompare(b));

// A screen that throws while rendering shows a way out instead of blanking the app.
const screenLayout = screenErrorLayout('DashboardScreen');

export function UserStack() {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      screenLayout={screenLayout}
      initialRouteName="DashboardScreen"
    >
      {routes.map(([name, Component]) => (
        <Screen key={name} name={name} component={Component} />
      ))}
    </Stack.Navigator>
  );
}
