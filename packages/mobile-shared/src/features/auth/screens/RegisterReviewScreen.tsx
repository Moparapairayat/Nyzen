import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts, radius, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { useAuth } from '../../../app/providers/AuthProvider';
import { authService } from '../../../lib/api/auth';
import { deviceKey } from '../../../lib/storage/deviceKey';
import { registrationResumeStore } from '../../../lib/storage/registrationResumeStore';
import { getCountryFlag } from '../../../lib/data/countryDirectory';
import { AuthButton } from '../components/AuthButton';
import { AuthError, AuthLink } from '../components/AuthBits';
import { SignupCheck, SignupStep } from '../components/SignupStep';
import { signup, signupError } from '../signupFlow';

type Row = { label: string; value: string; edit?: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatBirthday(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  return year && month && day ? `${day} ${MONTHS[month - 1]} ${year}` : '';
}

/** Sign-up, step 11: everything on one page, the agreements, and the button that opens the account. */
export function RegisterReviewScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { signIn } = useAuth();
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsEmail, setNeedsEmail] = useState(false);
  const inFlight = useRef(false);
  const data = signup.get();

  const rows: Row[] = [
    { label: 'Legal name', value: `${data.firstName} ${data.lastName}`.trim(), edit: 'RegisterNameScreen' },
    { label: 'Date of birth', value: formatBirthday(data.dateOfBirth), edit: 'RegisterBirthdayScreen' },
    {
      label: 'Home address',
      value: [data.address, data.city, data.region, data.zip].filter(Boolean).join(', '),
      edit: 'RegisterAddressScreen',
    },
    { label: 'ZenTag', value: data.username ? `@${data.username}` : '', edit: 'RegisterHandleScreen' },
    { label: 'Email', value: data.email },
    {
      label: 'Mobile',
      value: data.mobile ? `${data.country?.dial_code ?? ''} ${data.mobile}`.trim() : '',
      edit: 'RegisterPhoneScreen',
    },
    {
      label: 'Lives in',
      value: data.country ? `${getCountryFlag(data.country.code)}  ${data.country.name}` : '',
      edit: 'RegisterPhoneScreen',
    },
    { label: 'PIN', value: data.pin ? '•'.repeat(data.pin.length) : '', edit: 'RegisterPinScreen' },
  ];
  const missing = rows.find((row) => !row.value);

  const handleCreate = async () => {
    if (inFlight.current || !terms || !privacy || missing) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNeedsEmail(false);
    try {
      const current = signup.get();
      const response = await authService.register({
        first_name: current.firstName,
        last_name: current.lastName,
        username: current.username,
        email: current.email,
        password: current.social ? undefined : current.password,
        country: current.country?.code,
        country_code: current.country?.code,
        country_dial_code: current.country?.dial_code,
        mobile_number: current.mobile,
        pin: current.pin,
        registration_otp_token: current.token,
        ...(current.mobileToken ? { mobile_verification_token: current.mobileToken } : {}),
        date_of_birth: current.dateOfBirth,
        address: current.address,
        city: current.city,
        state: current.region || undefined,
        zip: current.zip || undefined,
        accept_terms: terms,
        accept_privacy: privacy,
      });
      const token = response.data?.access_token;
      const user = response.data?.user as Record<string, any> | undefined;
      if (!token || !user) throw new Error('The account was not opened');

      await registrationResumeStore.clearForEmail(current.email);
      const role = (user.role as 'user' | 'merchant') ?? 'user';
      // Signed in straight away, but held on the sign-up screens until the welcome is done.
      await signIn(
        {
          token,
          refreshToken: response.data?.refresh_token,
          tokenType: response.data?.token_type,
          user: { ...user, balance: user.balance ?? 0, role } as any,
          role,
        },
        'profile',
      );
      const welcome = {
        firstName: current.firstName,
        fullName: `${current.firstName} ${current.lastName}`.trim(),
        kycRequired: response.data?.registration_success?.kyc_required !== false,
      };
      signup.reset();
      const offerFingerprint = await deviceKey.isSupported().catch(() => false);
      navigation.reset({
        index: 0,
        routes: [{ name: offerFingerprint ? 'SetupBiometricScreen' : 'RegisterSuccessScreen', params: { welcome } }],
      });
    } catch (err) {
      const message = signupError(err, "We couldn't open your account. Please try again.");
      setError(message);
      if (/verification token|otp verification|invalid or expired/i.test(message)) {
        // The email check ran out; the next pass through the email step must send a new code.
        signup.patch({ token: '' });
        setNeedsEmail(true);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <SignupStep
      step="review"
      title="Check your details"
      subtitle="Make sure everything is right. Your name has to match your ID."
      footer={
        <AuthButton
          label="Open my account"
          onPress={() => void handleCreate()}
          loading={busy}
          disabled={!terms || !privacy || Boolean(missing)}
        />
      }
    >
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={row.label} style={[styles.row, index > 0 && styles.rowBorder]}>
            <View style={styles.flex}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={[styles.rowValue, !row.value && styles.rowMissing]} numberOfLines={1}>
                {row.value || 'Missing'}
              </Text>
            </View>
            {row.edit ? (
              <Pressable
                style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
                onPress={() => navigation.navigate(row.edit!, { fromReview: true })}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Change ${row.label.toLowerCase()}`}
              >
                <AppIcon name="edit" size={15} color={colors.primaryLight} />
              </Pressable>
            ) : (
              <AppIcon name="checkCircle" size={18} color={colors.success} weight="fill" />
            )}
          </View>
        ))}
      </View>

      <View style={styles.agree}>
        <SignupCheck checked={terms} onToggle={() => setTerms((value) => !value)}>
          I accept NyZen's <Text style={styles.strong}>Terms of Service</Text>
        </SignupCheck>
        <SignupCheck checked={privacy} onToggle={() => setPrivacy((value) => !value)}>
          I've read how NyZen uses my data in the <Text style={styles.strong}>Privacy Policy</Text>
        </SignupCheck>
      </View>

      <AuthError message={error} />
      {needsEmail ? (
        <AuthLink
          prefix="Took a while?"
          label="Confirm your email again"
          onPress={() => navigation.navigate('RegisterEmailScreen')}
        />
      ) : null}
    </SignupStep>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    pressed: {
      opacity: 0.7,
    },
    card: {
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    row: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 2,
    },
    rowBorder: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      marginTop: 2,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMissing: {
      color: colors.warning,
    },
    edit: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    agree: {
      marginTop: spacing.m,
    },
    strong: {
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
