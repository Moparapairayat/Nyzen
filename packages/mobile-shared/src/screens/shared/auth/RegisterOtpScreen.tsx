import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, OtpCodeInput, Screen, fonts, spacing } from '../../../components/ui';
import { AuthHeader } from './AuthHeader';
import { authService } from '../../../services/ui/auth';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userImages } from '../../../media/userImages';
import { useTheme } from '../../../hooks/useTheme';
import { registrationResumeStore } from '../../../services/registrationResumeStore';

type Params = {
  firstName: string;
  lastName: string;
  password: string;
  email: string;
  initialRequestId?: string;
  initialResendInSeconds?: number;
  initialExpiresInSeconds?: number;
  initialDevEmailOtp?: string;
  initialCountryDialCode?: string;
  resumeStep?: string;
  resumeUsername?: string;
  resumeCountryDialCode?: string;
  resumeMobileNumber?: string;
};

function getErrorMessage(error: unknown, fallback = 'OTP verification failed. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'Request timed out. Please try again.';
  }
  if (maybe?.message === 'Network Error') {
    return 'Unable to complete request right now. Please try again.';
  }
  return extractApiErrorMessage(error, fallback);
}

export function RegisterOtpScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    email,
    firstName,
    lastName,
    password,
    initialRequestId,
    initialResendInSeconds,
    initialExpiresInSeconds,
    initialDevEmailOtp,
    initialCountryDialCode,
    resumeStep,
    resumeUsername,
    resumeCountryDialCode,
    resumeMobileNumber,
  } = (route.params ?? {}) as Params;

  const [emailOtp, setEmailOtp] = useState('');
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState(initialRequestId ?? '');
  const [isStarting, setIsStarting] = useState(initialRequestId ? false : true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(initialResendInSeconds ?? 0);
  const [expiresSeconds, setExpiresSeconds] = useState(initialExpiresInSeconds ?? 0);
  const [devEmailOtp, setDevEmailOtp] = useState(initialDevEmailOtp ?? '');

  const handleOtpChange = (value: string) => {
    const cleaned = value.replace(/\D/g, '').slice(0, 6);
    setEmailOtp(cleaned);
  };

  const requestRegisterOtp = async (isResend = false) => {
    try {
      if (isResend) setIsResending(true);
      else setIsStarting(true);
      setError('');
      const response = await authService.startRegisterOtp({
        email,
        first_name: firstName,
        last_name: lastName,
        country: initialCountryDialCode,
        request_id: isResend ? requestId || undefined : undefined,
      });
      const data = response.data;
      if (!data?.request_id) {
        throw new Error('Invalid OTP start response');
      }
      setRequestId(data.request_id);
      setResendSeconds(data.resend_in_seconds ?? 30);
      setExpiresSeconds(data.expires_in_seconds ?? 0);
      setDevEmailOtp(data.dev_codes?.email_otp ?? '');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to send email OTP. Please try again.'));
    } finally {
      setIsStarting(false);
      setIsResending(false);
    }
  };

  useEffect(() => {
    if (initialRequestId) return;
    requestRegisterOtp(false);
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    if (expiresSeconds <= 0) return;
    const timer = setInterval(() => {
      setExpiresSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresSeconds]);

  const handleVerify = async () => {
    setError('');
    if (!emailOtp.trim()) {
      setError('Enter the email OTP code.');
      return;
    }
    if (!requestId) {
      setError('OTP session missing. Please resend OTP.');
      return;
    }
    setIsVerifying(true);
    try {
      const response = await authService.verifyRegisterOtp({
        request_id: requestId,
        email,
        email_token: emailOtp.trim(),
      });
      const verificationToken = response.data?.verification_token;
      if (!verificationToken) {
        throw new Error('Invalid OTP verify response');
      }
      const verificationExpiresIn = Number(response.data?.expires_in_seconds ?? 0);

      const draft = response.data?.draft ?? null;
      const draftStep = String(draft?.step ?? '').trim();
      const targetStep = draftStep || String(resumeStep ?? '').trim();
      const draftUsernameRaw =
        typeof draft?.username === 'string' ? draft.username : String(resumeUsername ?? '');
      const draftUsername = draftUsernameRaw.trim().replace(/^@+/, '').toLowerCase() || undefined;
      const resolvedCountryDialCode =
        typeof draft?.country === 'string'
          ? draft.country
          : resumeCountryDialCode || initialCountryDialCode;
      const initialMobileNumber =
        typeof draft?.mobile_number === 'string' ? draft.mobile_number : resumeMobileNumber;

      const nextFirstName = (typeof draft?.first_name === 'string' ? draft.first_name : firstName).trim();
      const nextLastName = (typeof draft?.last_name === 'string' ? draft.last_name : lastName).trim();

      const baseParams = {
        firstName: nextFirstName,
        lastName: nextLastName,
        email,
        password,
        registrationOtpToken: verificationToken,
      };

      await registrationResumeStore.set({
        email,
        verificationToken,
        expiresAt: Date.now() + Math.max(60, verificationExpiresIn) * 1000,
        firstName: nextFirstName,
        lastName: nextLastName,
        username: draftUsername,
        country: resolvedCountryDialCode,
        mobileNumber: initialMobileNumber,
      });

      if ((targetStep === 'USERNAME_SET' || targetStep === 'CONTACT_SET') && draftUsername) {
        navigation.navigate('RegisterContactScreen', {
          ...baseParams,
          username: draftUsername,
          initialCountryDialCode: resolvedCountryDialCode,
          initialMobileNumber,
        });
      } else {
        navigation.navigate('RegisterHandleScreen', {
          ...baseParams,
          initialUsername: draftUsername,
          initialCountryDialCode: resolvedCountryDialCode,
          initialMobileNumber,
          draftStep: targetStep || undefined,
        });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsVerifying(false);
    }
  };

  const canVerify = emailOtp.length === 6 && !isStarting && !isVerifying && expiresSeconds !== 0;
  const expiresLabel =
    expiresSeconds > 0
      ? `Session expires in ${Math.floor(expiresSeconds / 60)}:${String(expiresSeconds % 60).padStart(2, '0')}`
      : 'Session expired. Please resend OTP.';

  return (
    <Screen scroll contentStyle={styles.content}>
      <AuthHeader
        title="Verify Email"
        subtitle={`Enter OTP sent to ${email}`}
        logoSource={userImages.logoIcon}
        flatLogo
      />
      <Card>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.cardTitle}>Email verification</Text>
            <Text style={styles.cardSubtitle}>Check your inbox and enter the 6-digit OTP code.</Text>
          </View>
        <View style={styles.cardBadge}>
          <Ionicons name="mail-open-outline" size={16} color={colors.primary} />
        </View>
        </View>
        <OtpCodeInput label="Email OTP" value={emailOtp} onChange={handleOtpChange} autoFocus />
        <Text style={styles.expiresText}>{expiresLabel}</Text>
        {devEmailOtp ? (
          <View style={styles.devBox}>
            <Text style={styles.devTitle}>Dev OTP code</Text>
            <Text style={styles.devText}>{devEmailOtp}</Text>
          </View>
        ) : null}
        <Pressable
          style={styles.resendRow}
          disabled={isResending || resendSeconds > 0 || isStarting || !requestId}
          onPress={() => requestRegisterOtp(true)}
        >
          <Text style={styles.resendHint}>Did not receive?</Text>
          <Text
            style={[
              styles.resendLink,
              (isResending || resendSeconds > 0 || isStarting || !requestId) && styles.resendLinkDisabled,
            ]}
          >
            {isResending
              ? 'Resending...'
              : resendSeconds > 0
                ? `Resend in ${resendSeconds}s`
                : 'Resend code'}
          </Text>
        </Pressable>
      </Card>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label={isStarting ? 'Sending OTP...' : isVerifying ? 'Verifying...' : 'Verify'}
        style={styles.primaryAction}
        onPress={handleVerify}
        disabled={!canVerify}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof import('../../../components/ui/theme').lightColors) =>
  StyleSheet.create({
    content: {
      paddingTop: spacing.l,
    },
    cardHeader: {
      position: 'relative',
      paddingRight: 44,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.m,
      marginBottom: spacing.s,
    },
    cardBadge: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: 34,
      height: 34,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    cardTitle: {
      fontSize: 16,
      lineHeight: 22,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    cardSubtitle: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    resendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    expiresText: {
      marginTop: -spacing.xs,
      marginBottom: spacing.s,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    resendHint: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    resendLink: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    resendLinkDisabled: {
      color: colors.muted,
    },
    devBox: {
      marginTop: spacing.xs,
      marginBottom: spacing.s,
      padding: spacing.s,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.primarySoft,
    },
    devTitle: {
      fontSize: 11,
      lineHeight: 15,
      fontFamily: fonts.bold,
      color: colors.primaryDark,
      marginBottom: 4,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    devText: {
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    primaryAction: {
      width: '100%',
      marginTop: spacing.s,
    },
    error: {
      marginTop: spacing.s,
      color: colors.danger,
      fontFamily: fonts.regular,
    },
  });
