import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LoginScreen } from '../screens/shared/auth/LoginScreen';
import { LoginEmailOtpScreen } from '../screens/shared/auth/LoginEmailOtpScreen';
import { LoginSecurityPinScreen } from '../screens/shared/auth/LoginSecurityPinScreen';
import { RegisterScreen } from '../screens/shared/auth/RegisterScreen';
import { ForgotPinScreen } from '../screens/shared/auth/ForgotPinScreen';
import { ResetPinScreen } from '../screens/shared/auth/ResetPinScreen';
import { ResetPinSuccessScreen } from '../screens/shared/auth/ResetPinSuccessScreen';
import { ForgotPasswordScreen } from '../screens/shared/auth/ForgotPasswordScreen';
import { ForgotPasswordOtpScreen } from '../screens/shared/auth/ForgotPasswordOtpScreen';
import { ResetPasswordScreen } from '../screens/shared/auth/ResetPasswordScreen';
import { ResetPasswordSuccessScreen } from '../screens/shared/auth/ResetPasswordSuccessScreen';
import { RegisterEmailScreen } from '../screens/shared/auth/RegisterEmailScreen';
import { RegisterPasswordScreen } from '../screens/shared/auth/RegisterPasswordScreen';
import { RegisterPhoneScreen } from '../screens/shared/auth/RegisterPhoneScreen';
import { RegisterPinScreen } from '../screens/shared/auth/RegisterPinScreen';
import { RegisterNameScreen } from '../screens/shared/auth/RegisterNameScreen';
import { RegisterBirthdayScreen } from '../screens/shared/auth/RegisterBirthdayScreen';
import { RegisterAddressScreen } from '../screens/shared/auth/RegisterAddressScreen';
import { RegisterReviewScreen } from '../screens/shared/auth/RegisterReviewScreen';
import { RegisterOtpScreen } from '../screens/shared/auth/RegisterOtpScreen';
import { RegisterHandleScreen } from '../screens/shared/auth/RegisterHandleScreen';
import { RegisterSuccessScreen } from '../screens/shared/auth/RegisterSuccessScreen';
import { KycScreen } from '../screens/shared/auth/KycScreen';
import { KycDiditSessionScreen } from '../screens/shared/auth/KycDiditSessionScreen';
import { KycSuccessScreen } from '../screens/shared/auth/KycSuccessScreen';
import { SetupBiometricScreen } from '../screens/shared/auth/SetupBiometricScreen';
import { OnboardScreen } from '../screens/shared/onboard/OnboardScreen';
import { useAuth } from '../auth/AuthProvider';
import { AuthTheme } from '../hooks/useTheme';
import { screenErrorLayout } from '../components/ui/ErrorBoundary';

const Stack = createNativeStackNavigator();

// A screen that throws while rendering shows a way out instead of blanking the app.
const screenLayout = screenErrorLayout('OnboardScreen');

// Auth flow mirrors Flutter logic and keeps screens centralized.
export function AuthStack() {
  const { session } = useAuth();
  const stage = session?.stage;
  const initialRoute = stage === 'kyc' ? 'KycScreen' : 'OnboardScreen';

  // Every signed-out screen wears the onboarding's midnight jade, whatever the app theme.
  return (
    <AuthTheme>
    <Stack.Navigator
      key={initialRoute}
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#021A17' } }}
      screenLayout={screenLayout}
      initialRouteName={initialRoute}
    >
      <Stack.Screen name="OnboardScreen" component={OnboardScreen} />
      <Stack.Screen name="LoginScreen" component={LoginScreen} />
      <Stack.Screen name="LoginEmailOtpScreen" component={LoginEmailOtpScreen} />
      <Stack.Screen name="LoginSecurityPinScreen" component={LoginSecurityPinScreen} />
      {/* Sign-up, one question a screen, in this order. */}
      <Stack.Screen name="RegisterScreen" component={RegisterScreen} />
      <Stack.Screen name="RegisterEmailScreen" component={RegisterEmailScreen} />
      <Stack.Screen name="RegisterOtpScreen" component={RegisterOtpScreen} />
      <Stack.Screen name="RegisterPasswordScreen" component={RegisterPasswordScreen} />
      <Stack.Screen name="RegisterPhoneScreen" component={RegisterPhoneScreen} />
      <Stack.Screen name="RegisterPinScreen" component={RegisterPinScreen} />
      <Stack.Screen name="RegisterNameScreen" component={RegisterNameScreen} />
      <Stack.Screen name="RegisterBirthdayScreen" component={RegisterBirthdayScreen} />
      <Stack.Screen name="RegisterAddressScreen" component={RegisterAddressScreen} />
      <Stack.Screen name="RegisterHandleScreen" component={RegisterHandleScreen} />
      <Stack.Screen name="RegisterReviewScreen" component={RegisterReviewScreen} />
      <Stack.Screen name="SetupBiometricScreen" component={SetupBiometricScreen} />
      <Stack.Screen name="RegisterSuccessScreen" component={RegisterSuccessScreen} />
      <Stack.Screen name="ForgotPinScreen" component={ForgotPinScreen} />
      <Stack.Screen name="ResetPinScreen" component={ResetPinScreen} />
      <Stack.Screen name="ResetPinSuccessScreen" component={ResetPinSuccessScreen} />
      <Stack.Screen name="ForgotPasswordScreen" component={ForgotPasswordScreen} />
      <Stack.Screen name="ForgotPasswordOtpScreen" component={ForgotPasswordOtpScreen} />
      <Stack.Screen name="ResetPasswordScreen" component={ResetPasswordScreen} />
      <Stack.Screen name="ResetPasswordSuccessScreen" component={ResetPasswordSuccessScreen} />
      <Stack.Screen name="KycScreen" component={KycScreen} />
      <Stack.Screen name="KycDiditSessionScreen" component={KycDiditSessionScreen} />
      <Stack.Screen name="KycSuccessScreen" component={KycSuccessScreen} />
    </Stack.Navigator>
    </AuthTheme>
  );
}
