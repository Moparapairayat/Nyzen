import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as UserScreens from './userScreens';
import { RequireVerified } from './RequireVerified';
import { screenErrorLayout } from '../../ui/ErrorBoundary';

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

// Every screen that moves money out of the wallet: someone not yet verified meets the
// verify-first screen instead, at whichever step of the flow they land.
const MONEY_OUT = new Set([
  'SendMoneyScreen',
  'SendMoneyAmountScreen',
  'SendMoneyReviewScreen',
  'PaymentScreen',
  'PaymentAmountScreen',
  'PaymentReviewScreen',
  'PayLinkScreen',
  'MfsScreen',
  'MfsRecipientScreen',
  'MfsAmountScreen',
  'MfsReviewScreen',
  'UsdtSendScreen',
  'BankTransferScreen',
  'BankTransferAmountScreen',
  'BankTransferReviewScreen',
  'BillPayScreen',
  'BillPayAmountScreen',
  'BillPayReviewScreen',
  'EducationFeeScreen',
  'EducationFeeReviewScreen',
  'AirtimeRechargeScreen',
  'AirtimeAmountScreen',
  'AirtimeReviewScreen',
  'VirtualCardsScreen',
  'CardNetworkScreen',
  'CardDesignScreen',
  'CreateVCCardScreen',
  'CardProfileScreen',
  'VirtualCardReviewScreen',
]);

// A screen that throws while rendering shows a way out instead of blanking the app.
const screenLayout = screenErrorLayout('DashboardScreen');

const gated = new Map<string, React.ComponentType<any>>();
function screenFor(name: string, Component: React.ComponentType<any>) {
  if (!MONEY_OUT.has(name)) return Component;
  let wrapped = gated.get(name);
  if (!wrapped) {
    const Gated = (props: any) => (
      <RequireVerified>
        <Component {...props} />
      </RequireVerified>
    );
    Gated.displayName = `RequireVerified(${name})`;
    wrapped = Gated;
    gated.set(name, wrapped);
  }
  return wrapped;
}

export function UserStack() {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false }}
      screenLayout={screenLayout}
      initialRouteName="DashboardScreen"
    >
      {routes.map(([name, Component]) => (
        <Screen key={name} name={name} component={screenFor(name, Component)} />
      ))}
    </Stack.Navigator>
  );
}
