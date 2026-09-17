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
import { RegisterContactScreen } from '../screens/shared/auth/RegisterContactScreen';
import { RegisterOtpScreen } from '../screens/shared/auth/RegisterOtpScreen';
import { RegisterHandleScreen } from '../screens/shared/auth/RegisterHandleScreen';
import { RegisterSecurityPinScreen } from '../screens/shared/auth/RegisterSecurityPinScreen';
import { RegisterSuccessScreen } from '../screens/shared/auth/RegisterSuccessScreen';
import { EmailVerificationScreen } from '../screens/shared/auth/EmailVerificationScreen';
import { TwoFactorVerificationScreen } from '../screens/shared/auth/TwoFactorVerificationScreen';
import { OtpVerificationScreen } from '../screens/shared/auth/OtpVerificationScreen';
import { KycScreen } from '../screens/shared/auth/KycScreen';
import { KycDiditSessionScreen } from '../screens/shared/auth/KycDiditSessionScreen';
import { KycSuccessScreen } from '../screens/shared/auth/KycSuccessScreen';
import { SetupBiometricScreen } from '../screens/shared/auth/SetupBiometricScreen';
import { ProfileCompleteScreen } from '../screens/shared/auth/ProfileCompleteScreen';
import { OnboardScreen } from '../screens/shared/onboard/OnboardScreen';
import { useAuth } from '../auth/AuthProvider';

const Stack = createNativeStackNavigator();

// Auth flow mirrors Flutter logic and keeps screens centralized.
export function AuthStack() {
  const { session } = useAuth();
  const stage = session?.stage;
  const initialRoute = stage === 'kyc' ? 'KycDiditSessionScreen' : 'OnboardScreen';

  return (
    <Stack.Navigator key={initialRoute} screenOptions={{ headerShown: false }} initialRouteName={initialRoute}>
      <Stack.Screen name="OnboardScreen" component={OnboardScreen} />
      <Stack.Screen name="LoginScreen" component={LoginScreen} />
      <Stack.Screen name="LoginEmailOtpScreen" component={LoginEmailOtpScreen} />
      <Stack.Screen name="LoginSecurityPinScreen" component={LoginSecurityPinScreen} />
      <Stack.Screen name="RegisterScreen" component={RegisterScreen} />
      <Stack.Screen name="RegisterContactScreen" component={RegisterContactScreen} />
      <Stack.Screen name="RegisterOtpScreen" component={RegisterOtpScreen} />
      <Stack.Screen name="RegisterHandleScreen" component={RegisterHandleScreen} />
      <Stack.Screen name="RegisterSecurityPinScreen" component={RegisterSecurityPinScreen} />
      <Stack.Screen name="RegisterSuccessScreen" component={RegisterSuccessScreen} />
      <Stack.Screen name="OtpVerificationScreen" component={OtpVerificationScreen} />
      <Stack.Screen name="ProfileCompleteScreen" component={ProfileCompleteScreen} />
      <Stack.Screen name="ForgotPinScreen" component={ForgotPinScreen} />
      <Stack.Screen name="ResetPinScreen" component={ResetPinScreen} />
      <Stack.Screen name="ResetPinSuccessScreen" component={ResetPinSuccessScreen} />
      <Stack.Screen name="ForgotPasswordScreen" component={ForgotPasswordScreen} />
      <Stack.Screen name="ForgotPasswordOtpScreen" component={ForgotPasswordOtpScreen} />
      <Stack.Screen name="ResetPasswordScreen" component={ResetPasswordScreen} />
      <Stack.Screen name="ResetPasswordSuccessScreen" component={ResetPasswordSuccessScreen} />
      <Stack.Screen name="EmailVerificationScreen" component={EmailVerificationScreen} />
      <Stack.Screen name="TwoFactorVerificationScreen" component={TwoFactorVerificationScreen} />
      <Stack.Screen name="KycScreen" component={KycScreen} />
      <Stack.Screen name="KycDiditSessionScreen" component={KycDiditSessionScreen} />
      <Stack.Screen name="KycSuccessScreen" component={KycSuccessScreen} />
      <Stack.Screen name="SetupBiometricScreen" component={SetupBiometricScreen} />
    </Stack.Navigator>
  );
}
