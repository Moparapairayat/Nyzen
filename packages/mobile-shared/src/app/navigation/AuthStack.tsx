import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { LoginScreen } from '../../features/auth/screens/LoginScreen';
import { LoginEmailOtpScreen } from '../../features/auth/screens/LoginEmailOtpScreen';
import { LoginSecurityPinScreen } from '../../features/auth/screens/LoginSecurityPinScreen';
import { RegisterScreen } from '../../features/auth/screens/RegisterScreen';
import { ForgotPinScreen } from '../../features/auth/screens/ForgotPinScreen';
import { ResetPinScreen } from '../../features/auth/screens/ResetPinScreen';
import { ResetPinSuccessScreen } from '../../features/auth/screens/ResetPinSuccessScreen';
import { ForgotPasswordScreen } from '../../features/auth/screens/ForgotPasswordScreen';
import { ForgotPasswordOtpScreen } from '../../features/auth/screens/ForgotPasswordOtpScreen';
import { ResetPasswordScreen } from '../../features/auth/screens/ResetPasswordScreen';
import { ResetPasswordSuccessScreen } from '../../features/auth/screens/ResetPasswordSuccessScreen';
import { RegisterEmailScreen } from '../../features/auth/screens/RegisterEmailScreen';
import { RegisterPasswordScreen } from '../../features/auth/screens/RegisterPasswordScreen';
import { RegisterPhoneScreen } from '../../features/auth/screens/RegisterPhoneScreen';
import { RegisterPhoneOtpScreen } from '../../features/auth/screens/RegisterPhoneOtpScreen';
import { screenErrorLayout } from '../../ui/ErrorBoundary';
import { RegisterPinScreen } from '../../features/auth/screens/RegisterPinScreen';
import { RegisterNameScreen } from '../../features/auth/screens/RegisterNameScreen';
import { RegisterBirthdayScreen } from '../../features/auth/screens/RegisterBirthdayScreen';
import { RegisterAddressScreen } from '../../features/auth/screens/RegisterAddressScreen';
import { RegisterReviewScreen } from '../../features/auth/screens/RegisterReviewScreen';
import { RegisterOtpScreen } from '../../features/auth/screens/RegisterOtpScreen';
import { RegisterHandleScreen } from '../../features/auth/screens/RegisterHandleScreen';
import { RegisterSuccessScreen } from '../../features/auth/screens/RegisterSuccessScreen';
import { KycScreen } from '../../features/kyc/screens/KycScreen';
import { KycDiditSessionScreen } from '../../features/kyc/screens/KycDiditSessionScreen';
import { KycSuccessScreen } from '../../features/kyc/screens/KycSuccessScreen';
import { SetupBiometricScreen } from '../../features/auth/screens/SetupBiometricScreen';
import { OnboardScreen } from '../../features/onboarding/screens/OnboardScreen';
import { useAuth } from '../providers/AuthProvider';
import { AuthTheme } from '../../lib/hooks/useTheme';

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
      <Stack.Screen name="RegisterPhoneOtpScreen" component={RegisterPhoneOtpScreen} />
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
