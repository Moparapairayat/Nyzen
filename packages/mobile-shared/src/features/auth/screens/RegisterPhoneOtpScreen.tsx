import React, { useEffect, useRef, useState } from 'react';
import { Linking, Text } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { OtpCodeInput, fonts } from '../../../ui';
import { authService } from '../../../lib/api/auth';
import { AuthButton } from '../components/AuthButton';
import { AuthError, DevCode, ResendCode } from '../components/AuthBits';
import { SignupStep, SignupWhy } from '../components/SignupStep';
import { signup, signupError } from '../signupFlow';

/** Sign-up, step 5b: the code sent to the mobile number on WhatsApp. It checks itself on the last digit. */
export function RegisterPhoneOtpScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const fromReview = Boolean(route.params?.fromReview);
  const { country, mobile } = signup.get();
  const shownNumber = `${country?.dial_code ?? ''} ${mobile}`.trim();
  const [code, setCode] = useState('');
  const [requestId, setRequestId] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [expiresSeconds, setExpiresSeconds] = useState(0);
  const [devCode, setDevCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const verifyingRef = useRef(false);

  const sendCode = async () => {
    setSending(true);
    setError('');
    try {
      const response = await authService.startMobileOtp({
        country_code: String(country?.code ?? '').toUpperCase(),
        mobile_number: mobile,
      });
      const data = response.data;
      if (!data?.request_id) throw new Error('No code was sent');
      setRequestId(data.request_id);
      setResendSeconds(data.resend_in_seconds ?? 60);
      setExpiresSeconds(data.expires_in_seconds ?? 0);
      setDevCode(data.dev_code ?? '');
      setCode('');
    } catch (err) {
      setError(signupError(err, "We couldn't send the WhatsApp code. Please try again."));
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    void sendCode();
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setInterval(() => setResendSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendSeconds > 0]);

  useEffect(() => {
    if (expiresSeconds <= 0) return undefined;
    const timer = setInterval(() => setExpiresSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [expiresSeconds > 0]);

  const verify = async (value: string) => {
    if (verifyingRef.current || value.length !== 6 || !requestId) return;
    verifyingRef.current = true;
    setVerifying(true);
    setError('');
    try {
      const response = await authService.verifyMobileOtp({ request_id: requestId, code: value });
      const token = response.data?.mobile_verification_token;
      if (!token) throw new Error('The code could not be checked');
      signup.patch({ mobileToken: token, mobileVerifiedFor: `${country?.code ?? ''}:${mobile}` });
      navigation.navigate(fromReview ? 'RegisterReviewScreen' : 'RegisterPinScreen');
    } catch (err) {
      setError(signupError(err, "That code didn't work. Check it and try again."));
      setCode('');
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  };

  const expired = requestId !== '' && expiresSeconds <= 0 && !sending;

  return (
    <SignupStep
      step="phone"
      title="Check WhatsApp"
      subtitle={`Enter the 6-digit code we sent on WhatsApp to ${shownNumber || 'your number'}.`}
      footer={
        <AuthButton
          label={sending && !requestId ? 'Sending code…' : 'Verify number'}
          onPress={() => void verify(code)}
          loading={verifying}
          disabled={code.length !== 6 || !requestId || expired}
        />
      }
    >
      <OtpCodeInput
        value={code}
        onChange={(value) => {
          const digits = value.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          if (error) setError('');
          if (digits.length === 6) void verify(digits);
        }}
        autoFocus
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
      />
      <ResendCode
        waitSeconds={resendSeconds}
        busy={sending}
        onResend={() => void sendCode()}
        expiresSeconds={expiresSeconds}
      />
      <DevCode code={devCode} />
      <AuthError message={expired ? 'This code has expired. Send a new one.' : error} />
      <SignupWhy icon="whatsapp">
        {'The code comes from NyZen on WhatsApp. '}
        <Link onPress={() => void Linking.openURL('whatsapp://').catch(() => undefined)}>Open WhatsApp</Link>
        {' · Wrong number? '}
        <Link onPress={() => navigation.goBack()}>Change it</Link>
      </SignupWhy>
    </SignupStep>
  );
}

function Link({ onPress, children }: { onPress: () => void; children?: React.ReactNode }) {
  return (
    <Text onPress={onPress} style={{ fontFamily: fonts.bold, textDecorationLine: 'underline' }} accessibilityRole="link">
      {children}
    </Text>
  );
}
