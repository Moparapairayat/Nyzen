import React, { useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { OtpCodeInput } from '../../../ui';
import { authService } from '../../../lib/api/auth';
import { registrationResumeStore } from '../../../lib/storage/registrationResumeStore';
import { AuthButton } from '../components/AuthButton';
import { AuthError, DevCode, ResendCode } from '../components/AuthBits';
import { SignupStep, SignupWhy } from '../components/SignupStep';
import { prefillFromDraft, signup, signupError, useSignupCountries } from '../signupFlow';

/** Sign-up, step 3: the code from the email. It checks itself on the last digit. */
export function RegisterOtpScreen() {
  const navigation = useNavigation<any>();
  const { countries } = useSignupCountries();
  const email = signup.get().email;
  const [code, setCode] = useState('');
  const [requestId, setRequestId] = useState(() => signup.get().requestId);
  const [resendSeconds, setResendSeconds] = useState(() => signup.get().resendInSeconds);
  const [expiresSeconds, setExpiresSeconds] = useState(() => signup.get().expiresInSeconds);
  const [devCode, setDevCode] = useState(() => signup.get().devCode);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const verifyingRef = useRef(false);

  const sendCode = async (again: boolean) => {
    setSending(true);
    setError('');
    try {
      const current = signup.get();
      const response = await authService.startRegisterOtp({
        email,
        ...(current.country?.dial_code ? { country: current.country.dial_code } : {}),
        ...(again && requestId ? { request_id: requestId } : {}),
      });
      const data = response.data;
      if (!data?.request_id) throw new Error('No code was sent');
      setRequestId(data.request_id);
      setResendSeconds(data.resend_in_seconds ?? 30);
      setExpiresSeconds(data.expires_in_seconds ?? 0);
      setDevCode(data.dev_codes?.email_otp ?? '');
      signup.patch({ requestId: data.request_id });
      if (again) setCode('');
    } catch (err) {
      setError(signupError(err, "We couldn't send the code. Please try again."));
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (!requestId && email) void sendCode(false);
    // Only when the screen opens without a code on the way.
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
      const response = await authService.verifyRegisterOtp({ request_id: requestId, email, email_token: value });
      const token = response.data?.verification_token;
      if (!token) throw new Error('The code could not be checked');
      prefillFromDraft(response.data?.draft ?? null, countries);
      signup.patch({ token });
      const current = signup.get();
      await registrationResumeStore.set({
        email,
        verificationToken: token,
        expiresAt: Date.now() + Math.max(60, Number(response.data?.expires_in_seconds ?? 0)) * 1000,
        firstName: current.firstName || undefined,
        lastName: current.lastName || undefined,
        username: current.username || undefined,
        country: current.country?.dial_code,
        mobileNumber: current.mobile || undefined,
      });
      navigation.navigate('RegisterPasswordScreen');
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
      step="otp"
      title="Check your email"
      subtitle={`Enter the 6-digit code we sent to ${email || 'your email'}.`}
      footer={
        <AuthButton
          label={sending && !requestId ? 'Sending code…' : 'Verify email'}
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
        onResend={() => void sendCode(true)}
        expiresSeconds={expiresSeconds}
      />
      <DevCode code={devCode} />
      <AuthError message={expired ? 'This code has expired. Send a new one.' : error} />
      <SignupWhy icon="mailOpen">
        Can't find it? Check your spam or promotions folder. It can take a minute to arrive.
      </SignupWhy>
    </SignupStep>
  );
}
